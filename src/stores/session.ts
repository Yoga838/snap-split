import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { calculateSplit } from '@core/calculation/engine';
import type { Item, Participant, Assignment, Adjustment, CalculationResult, AdjustmentType, CalculationType } from '@core/calculation/types';
import { uid } from '@/shared/format';

export interface PaymentInfo { type: 'bank' | 'ewallet' | 'qris'; provider: string; accountName: string; accountValue: string; }

const DRAFT_KEY = 'snapsplit-draft-v1';

export const useSessionStore = defineStore('session', () => {
  const merchantName = ref('Kafe Contoh');
  const items = ref<Item[]>([]);
  const participants = ref<Participant[]>([]);
  const assignments = ref<Assignment[]>([]);
  const adjustments = ref<Adjustment[]>([]);
  const printedTotal = ref<number | undefined>(undefined);
  const priceIncludesTax = ref(false);
  const payerParticipantId = ref<string>('');
  const paymentInfo = ref<PaymentInfo>({ type: 'bank', provider: '', accountName: '', accountValue: '' });

  const sortedParticipants = computed(() => [...participants.value].sort((a, b) => a.sortOrder - b.sortOrder));
  const result = computed<CalculationResult>(() => calculateSplit({
    items: items.value, participants: sortedParticipants.value, assignments: assignments.value,
    adjustments: adjustments.value, printedTotal: printedTotal.value, priceIncludesTax: priceIncludesTax.value,
  }));
  const unassignedItems = computed(() => {
    const assigned = new Set(assignments.value.map((a) => a.receiptItemId));
    return items.value.filter((i) => !assigned.has(i.id));
  });
  const canFinalize = computed(() =>
    participants.value.length >= 2 && unassignedItems.value.length === 0 &&
    !!payerParticipantId.value && result.value.validation.sumMatchesGrandTotal &&
    (printedTotal.value === undefined || result.value.validation.sumMatchesPrintedTotal === true) &&
    !result.value.participantTotals.some((p) => p.total < 0));

  // --- Participants ---
  function addParticipant(name: string): Participant | null {
    const trimmed = name.trim();
    if (!trimmed) return null;
    if (participants.value.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) return null;
    const p: Participant = { id: uid(), name: trimmed, sortOrder: participants.value.length, isHost: participants.value.length === 0 };
    participants.value.push(p);
    return p;
  }
  function renameParticipant(id: string, name: string) {
    const p = participants.value.find((x) => x.id === id);
    const trimmed = name.trim();
    if (!p || !trimmed) return;
    if (participants.value.some((x) => x.id !== id && x.name.toLowerCase() === trimmed.toLowerCase())) return;
    p.name = trimmed;
  }
  function removeParticipant(id: string) {
    participants.value = participants.value.filter((p) => p.id !== id);
    assignments.value = assignments.value.filter((a) => a.participantId !== id);
    participants.value.forEach((p, i) => { p.sortOrder = i; });
    if (payerParticipantId.value === id) payerParticipantId.value = '';
  }
  function setHost(id: string) { participants.value.forEach((p) => { p.isHost = p.id === id; }); }

  // --- Items ---
  function addItem(name: string, unitPrice: number, quantity = 1): Item {
    const item: Item = { id: uid(), name: name || 'Item', quantity, unitPrice, totalPrice: unitPrice * quantity, sortOrder: items.value.length };
    items.value.push(item);
    return item;
  }
  function updateItem(id: string, patch: Partial<Item>) {
    const item = items.value.find((i) => i.id === id);
    if (!item) return;
    Object.assign(item, patch);
    item.totalPrice = item.unitPrice * item.quantity;
  }
  function removeItem(id: string) {
    items.value = items.value.filter((i) => i.id !== id);
    assignments.value = assignments.value.filter((a) => a.receiptItemId !== id);
    items.value.forEach((i, idx) => { i.sortOrder = idx; });
  }

  // --- Assignments ---
  function sharesForItem(itemId: string): Assignment[] { return assignments.value.filter((a) => a.receiptItemId === itemId); }
  function setShare(itemId: string, participantId: string, units: number) {
    assignments.value = assignments.value.filter((a) => !(a.receiptItemId === itemId && a.participantId === participantId));
    if (units > 0) assignments.value.push({ receiptItemId: itemId, participantId, shareUnits: Math.floor(units) });
  }
  function toggleParticipantOnItem(itemId: string, participantId: string) {
    const existing = assignments.value.find((a) => a.receiptItemId === itemId && a.participantId === participantId);
    setShare(itemId, participantId, existing ? 0 : 1);
  }
  function assignAllToAll() {
    assignments.value = [];
    items.value.forEach((item) => participants.value.forEach((p) => assignments.value.push({ receiptItemId: item.id, participantId: p.id, shareUnits: 1 })));
  }

  // --- Adjustments ---
  function getAdjustment(type: AdjustmentType): Adjustment | undefined { return adjustments.value.find((a) => a.type === type); }
  function setAdjustment(type: AdjustmentType, calculationType: CalculationType, value: number) {
    const existing = getAdjustment(type);
    if (existing) {
      existing.calculationType = calculationType;
      if (calculationType === 'percentage') { existing.rateBps = Math.round(value * 100); existing.amount = undefined; }
      else { existing.amount = Math.round(value); existing.rateBps = undefined; }
      return;
    }
    if (value === 0) return;
    adjustments.value.push({
      id: uid(), type, calculationType, allocationMethod: 'proportional',
      ...(calculationType === 'percentage' ? { rateBps: Math.round(value * 100) } : { amount: Math.round(value) }),
    });
  }
  function clearAdjustment(type: AdjustmentType) { adjustments.value = adjustments.value.filter((a) => a.type !== type); }

  // --- Flow helpers ---
  function loadExample() {
    reset();
    merchantName.value = 'Kafe Contoh';
    const ndi = addParticipant('Andi'); const budi = addParticipant('Budi'); const citra = addParticipant('Citra');
    if (!ndi || !budi || !citra) return;
    const i1 = addItem('Nasi Goreng', 30000); const i2 = addItem('Chicken Katsu', 45000);
    const i3 = addItem('Beef Steak', 55000); const i4 = addItem('Kentang', 20000);
    setShare(i1.id, ndi.id, 1); setShare(i2.id, budi.id, 1); setShare(i3.id, citra.id, 1);
    [ndi, budi, citra].forEach((p) => setShare(i4.id, p.id, 1));
    setAdjustment('discount', 'fixed', 15000); setAdjustment('service', 'percentage', 5);
    setAdjustment('tax', 'percentage', 10); setAdjustment('rounding', 'fixed', 75);
    printedTotal.value = 156000; payerParticipantId.value = ndi.id;
  }
  function reset() {
    merchantName.value = ''; items.value = []; participants.value = []; assignments.value = [];
    adjustments.value = []; printedTotal.value = undefined; priceIncludesTax.value = false;
    payerParticipantId.value = ''; paymentInfo.value = { type: 'bank', provider: '', accountName: '', accountValue: '' };
  }

  // --- Draft persistence (localStorage; IndexedDB adalah P1) ---
  watch([merchantName, items, participants, assignments, adjustments, printedTotal, priceIncludesTax, payerParticipantId, paymentInfo],
    () => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({
          merchantName: merchantName.value, items: items.value, participants: participants.value,
          assignments: assignments.value, adjustments: adjustments.value, printedTotal: printedTotal.value,
          priceIncludesTax: priceIncludesTax.value, payerParticipantId: payerParticipantId.value, paymentInfo: paymentInfo.value,
        }));
      } catch { /* ignore quota */ }
    }, { deep: true });

  function restoreDraft(): boolean {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      merchantName.value = d.merchantName ?? ''; items.value = d.items ?? []; participants.value = d.participants ?? [];
      assignments.value = d.assignments ?? []; adjustments.value = d.adjustments ?? [];
      printedTotal.value = d.printedTotal; priceIncludesTax.value = !!d.priceIncludesTax;
      payerParticipantId.value = d.payerParticipantId ?? ''; paymentInfo.value = d.paymentInfo ?? paymentInfo.value;
      return items.value.length > 0 || participants.value.length > 0;
    } catch { return false; }
  }
  function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ } }

  return {
    merchantName, items, participants, assignments, adjustments, printedTotal, priceIncludesTax,
    payerParticipantId, paymentInfo,
    sortedParticipants, result, unassignedItems, canFinalize,
    addParticipant, renameParticipant, removeParticipant, setHost,
    addItem, updateItem, removeItem,
    sharesForItem, setShare, toggleParticipantOnItem, assignAllToAll,
    getAdjustment, setAdjustment, clearAdjustment,
    loadExample, reset, restoreDraft, clearDraft,
  };
});
