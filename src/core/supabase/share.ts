import { supabase, ensureAnonymousUser, isSupabaseConfigured } from './client';
import { calculateSplit } from '@core/calculation/engine';
import type { Adjustment, Assignment, CalculationResult, Item, Participant } from '@core/calculation/types';
import type { PaymentInfo } from '@/stores/session';

export interface SharePayloadParticipant {
  id: string;
  name: string;
  isHost: boolean;
  sortOrder: number;
  total: number;
  itemTotal: number;
  discountTotal: number;
  serviceTotal: number;
  taxTotal: number;
  roundingTotal: number;
  otherTotal: number;
  items: Array<{ name: string; quantity: number; unitPrice: number; totalPrice: number; totalAmount: number; shareUnits: number; totalUnits: number }>;
}

export interface SharedSessionData {
  merchantName: string;
  grandTotal: number;
  subtotal: number;
  discountTotal: number;
  serviceTotal: number;
  taxTotal: number;
  roundingTotal: number;
  otherTotal: number;
  payerName: string;
  payerParticipantId: string;
  participants: SharePayloadParticipant[];
  paymentInfo: PaymentInfo | null;
  expiresAt: string;
}

/** SHA-256 hex of token (for local fallback hashing parity with edge functions). */
async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------- Local fallback (used when Supabase env is not configured yet) ----------
const LOCAL_KEY = 'snapsplit-local-shares-v1';
interface LocalShare { tokenHash: string; expiresAt: string; createdAt: string; data: SharedSessionData; revokedAt?: string }

function loadLocal(): Record<string, LocalShare> {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '{}'); } catch { return {}; }
}
function saveLocal(map: Record<string, LocalShare>) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(map)); } catch { /* ignore */ }
}

// ---------- Persist host session to Supabase ----------

export interface PersistInput {
  merchantName: string;
  items: Array<{ id: string; name: string; quantity: number; unitPrice: number; totalPrice: number; sortOrder: number }>;
  participants: Array<{ id: string; name: string; sortOrder: number; isHost: boolean }>;
  assignments: Array<{ receiptItemId: string; participantId: string; shareUnits: number }>;
  adjustments: Array<{ id: string; type: string; calculationType: string; allocationMethod: string; rateBps?: number; amount?: number }>;
  result: CalculationResult;
  payerParticipantId: string;
  paymentInfo: PaymentInfo;
}

/**
 * Saves the confirmed split to Supabase (RLS-scoped to anonymous owner).
 * Returns the session id. Throws when Supabase is not configured.
 */
export async function persistSession(input: PersistInput): Promise<string> {
  if (!supabase) throw new Error('Supabase belum dikonfigurasi (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY kosong).');
  const ownerId = await ensureAnonymousUser();
  if (!ownerId) throw new Error('Gagal masuk sebagai pengguna anonim.');
  const { data: session, error: sErr } = await supabase
    .from('split_sessions')
    .insert({ owner_id: ownerId, title: input.merchantName || 'Tagihan', status: 'active' })
    .select('id')
    .single();
  if (sErr || !session) throw sErr ?? new Error('Gagal membuat sesi');

  const sessionId = session.id as string;
  const idMap = new Map<string, string>(); // local id -> db id

  const { data: receipt, error: rErr } = await supabase
    .from('receipts')
    .insert({
      session_id: sessionId,
      merchant_name: input.merchantName || null,
      subtotal: input.result.subtotal,
      discount_total: input.result.discountTotal,
      service_total: input.result.serviceTotal,
      tax_total: input.result.taxTotal,
      rounding_total: input.result.roundingTotal,
      other_total: input.result.otherTotal,
      grand_total: input.result.grandTotal,
    })
    .select('id')
    .single();
  if (rErr || !receipt) throw rErr ?? new Error('Gagal menyimpan struk');
  const receiptId = receipt.id as string;

  // Participants first (items reference participants via assignments)
  const participantRows = input.participants.map((p) => ({
    session_id: sessionId, name: p.name, is_host: p.isHost, sort_order: p.sortOrder,
  }));
  const { data: insertedParticipants, error: pErr } = await supabase
    .from('participants').insert(participantRows).select('id, name');
  if (pErr) throw pErr;
  (insertedParticipants ?? []).forEach((row, i) => {
    idMap.set(input.participants[i].id, row.id);
    idMap.set(`name:${row.name}`, row.id);
  });

  const { data: insertedItems, error: iErr } = await supabase
    .from('receipt_items')
    .insert(input.items.map((it) => ({
      receipt_id: receiptId, name: it.name, quantity: it.quantity,
      unit_price: it.unitPrice, total_price: it.totalPrice, sort_order: it.sortOrder,
    })))
    .select('id');
  if (iErr) throw iErr;
  (insertedItems ?? []).forEach((row, i) => idMap.set(input.items[i].id, row.id));

  if (input.assignments.length) {
    const rows = input.assignments
      .filter((a) => idMap.has(a.receiptItemId) && idMap.has(a.participantId))
      .map((a) => ({
        receipt_item_id: idMap.get(a.receiptItemId)!,
        participant_id: idMap.get(a.participantId)!,
        share_units: a.shareUnits,
      }));
    if (rows.length) {
      const { error } = await supabase.from('item_assignments').insert(rows);
      if (error) throw error;
    }
  }

  if (input.adjustments.length) {
    const { error } = await supabase.from('bill_adjustments').insert(
      input.adjustments.map((a) => ({
        receipt_id: receiptId, type: a.type, calculation_type: a.calculationType,
        allocation_method: a.allocationMethod, rate: a.rateBps ?? null, amount: a.amount ?? 0,
      })),
    );
    if (error) throw error;
  }

  const payerDbId = idMap.get(input.payerParticipantId);
  if (payerDbId) {
    await supabase.from('split_sessions').update({ payer_participant_id: payerDbId }).eq('id', sessionId);
  }

  if (input.paymentInfo.accountValue.trim()) {
    const { error } = await supabase.from('payment_methods').insert({
      session_id: sessionId,
      type: input.paymentInfo.type,
      provider: input.paymentInfo.provider || null,
      account_name: input.paymentInfo.accountName || null,
      account_value: input.paymentInfo.accountValue,
    });
    if (error) throw error;
  }

  return sessionId;
}

// ---------- Share token lifecycle ----------

export interface CreatedShare { token: string; shareUrl: string; expiresAt: string; sessionId: string | null; local: boolean }

export async function createShareLink(data: SharedSessionData, sessionIdHint?: string): Promise<CreatedShare> {
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  if (isSupabaseConfigured && supabase) {
    const sessionId = sessionIdHint;
    if (!sessionId) throw new Error('Simpan sesi terlebih dahulu sebelum membuat link.');
    const { data, error } = await supabase.functions.invoke('create-share-token', {
      body: { sessionId, expiresInDays: 30 },
    });
    if (error) throw error;
    const token = (data as { token: string }).token;
    const exp = (data as { expiresAt: string }).expiresAt;
    return { token, shareUrl: `${window.location.origin}/share/${token}`, expiresAt: exp, sessionId, local: false };
  }

  // Local fallback: token tidak terhubung server, hanya berlaku di browser ini.
  const token = randomToken();
  const map = loadLocal();
  map[token] = { tokenHash: await sha256Hex(token), expiresAt, createdAt: new Date().toISOString(), data };
  saveLocal(map);
  return { token, shareUrl: `${window.location.origin}/share/${token}`, expiresAt, sessionId: null, local: true };
}

export async function revokeShareLink(token: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.functions.invoke('revoke-share-token', { body: { token } });
    if (error) throw error;
    return;
  }
  const map = loadLocal();
  const entry = map[token];
  if (entry) { entry.revokedAt = new Date().toISOString(); map[token] = entry; saveLocal(map); }
}

/** Guest-side fetch. Uses Edge Function when configured, otherwise local storage fallback. */
export async function fetchSharedSession(token: string): Promise<SharedSessionData> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.functions.invoke('get-shared-session', { body: { token } });
    if (error) {
      let msg = error.message;
      try {
        const body = await (error as { context?: Response }).context?.json();
        if (body?.error) msg = body.error;
      } catch { /* ignore */ }
      throw new Error(msg);
    }
    return mapEdgePayloadToSharedSession(data as EdgeSharedResponse);
  }
  const map = loadLocal();
  const entry = map[token];
  if (!entry) throw new Error('Tautan tidak ditemukan.');
  if (entry.revokedAt) throw new Error('Tautan telah dicabut oleh pembuat tagihan.');
  if (new Date(entry.expiresAt).getTime() < Date.now()) throw new Error('Tautan telah kedaluwarsa.');
  return entry.data;
}

interface EdgeSharedResponse {
  merchantName: string;
  grandTotal: number;
  subtotal: number;
  discountTotal: number;
  serviceTotal: number;
  taxTotal: number;
  roundingTotal: number;
  otherTotal: number;
  priceIncludesTax?: boolean;
  payerName: string;
  payerParticipantId: string;
  expiresAt: string;
  participants: Array<{ id: string; name: string; is_host: boolean; sort_order: number }>;
  items: Array<{ id: string; name: string; quantity: number; unit_price: number; total_price: number; sort_order: number }>;
  assignments: Array<{ receipt_item_id: string; participant_id: string; share_units: number }>;
  adjustments: Array<{ id: string; type: Adjustment['type']; calculation_type: Adjustment['calculationType']; allocation_method: Adjustment['allocationMethod']; rate: number | null; amount: number }>;
  paymentInfo: { type: PaymentInfo['type']; provider: string | null; account_name: string | null; account_value: string } | null;
}

function mapEdgePayloadToSharedSession(raw: EdgeSharedResponse): SharedSessionData {
  const participants: Participant[] = raw.participants.map((p) => ({
    id: p.id, name: p.name, isHost: p.is_host, sortOrder: p.sort_order,
  }));
  const items: Item[] = raw.items.map((it) => ({
    id: it.id, name: it.name, quantity: it.quantity,
    unitPrice: Number(it.unit_price), totalPrice: Number(it.total_price), sortOrder: it.sort_order,
  }));
  const assignments: Assignment[] = raw.assignments.map((a) => ({
    receiptItemId: a.receipt_item_id, participantId: a.participant_id, shareUnits: Number(a.share_units),
  }));
  const adjustments: Adjustment[] = (raw.adjustments ?? []).map((a) => ({
    id: a.id, type: a.type, calculationType: a.calculation_type, allocationMethod: a.allocation_method,
    rateBps: a.rate ?? undefined, amount: Number(a.amount ?? 0),
  }));

  const calc = calculateSplit({
    items, participants, assignments, adjustments, priceIncludesTax: Boolean(raw.priceIncludesTax),
  });

  const mappedParticipants: SharePayloadParticipant[] = calc.participantTotals.map((pt) => {
    const pMeta = participants.find((p) => p.id === pt.participantId);
    const pItems = items.flatMap((item) => {
      const shares = assignments.filter((a) => a.receiptItemId === item.id);
      const mine = shares.find((a) => a.participantId === pt.participantId);
      if (!mine) return [];
      const totalUnits = shares.reduce((s, a) => s + a.shareUnits, 0) || 1;
      return [{
        name: item.name, quantity: item.quantity, unitPrice: item.unitPrice, totalPrice: item.totalPrice,
        totalAmount: Math.round((item.totalPrice * mine.shareUnits) / totalUnits),
        shareUnits: mine.shareUnits, totalUnits,
      }];
    });
    return {
      id: pt.participantId, name: pt.participantName, isHost: pMeta?.isHost ?? false,
      sortOrder: pMeta?.sortOrder ?? 0, total: pt.total, itemTotal: pt.itemTotal,
      discountTotal: pt.discountTotal, serviceTotal: pt.serviceTotal, taxTotal: pt.taxTotal,
      roundingTotal: pt.roundingTotal, otherTotal: pt.otherTotal, items: pItems,
    };
  });

  return {
    merchantName: raw.merchantName,
    grandTotal: calc.grandTotal, subtotal: calc.subtotal,
    discountTotal: calc.discountTotal, serviceTotal: calc.serviceTotal,
    taxTotal: calc.taxTotal, roundingTotal: calc.roundingTotal, otherTotal: calc.otherTotal,
    payerName: raw.payerName, payerParticipantId: raw.payerParticipantId,
    participants: mappedParticipants,
    paymentInfo: raw.paymentInfo ? {
      type: raw.paymentInfo.type,
      provider: raw.paymentInfo.provider ?? '',
      accountName: raw.paymentInfo.account_name ?? '',
      accountValue: raw.paymentInfo.account_value,
    } : null,
    expiresAt: raw.expiresAt,
  };
}

export function isLocalShare(token: string): boolean {
  return !isSupabaseConfigured && Boolean(loadLocal()[token]);
}
