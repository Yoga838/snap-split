<template>
  <WizardShell title="Hasil patungan" :subtitle="`${store.merchantName || 'Tagihan'} · ${store.participants.length} orang · dibayar ${payerName}`" :step="6" back-to="/pay">
    <section class="brutal rounded-2xl bg-white px-4 py-3" aria-label="Total">
      <p class="text-sm font-extrabold opacity-80">Total tagihan</p>
      <p class="text-[30px] leading-none font-black">{{ formatIDR(result.grandTotal) }}</p>
      <p class="mt-1 text-sm font-bold opacity-80">Subtotal {{ formatNum(result.subtotal) }} · Diskon −{{ formatNum(result.discountTotal) }} · Service {{ formatNum(result.serviceTotal) }} · Pajak {{ formatNum(result.taxTotal) }} · Pembulatan {{ formatNum(result.roundingTotal) }}<span v-if="result.otherTotal"> · Lainnya {{ formatNum(result.otherTotal) }}</span></p>
    </section>

    <div v-if="!result.validation.isValid" class="mt-3 brutal-sm bg-[#FECACA] rounded-2xl p-3" role="alert">
      <p class="font-black text-sm">Belum bisa dibagikan:</p>
      <ul class="mt-1 list-disc pl-5 text-sm font-bold"><li v-for="(e, i) in result.validation.errors" :key="i">{{ e }}</li></ul>
    </div>

    <section class="mt-4 space-y-3" aria-label="Rincian peserta">
      <article v-for="(p, idx) in result.participantTotals" :key="p.participantId" class="brutal rounded-2xl p-3" :style="{ background: itemColor(idx) }">
        <div class="flex items-baseline justify-between gap-2">
          <h3 class="font-black text-lg">{{ p.participantName }}<span v-if="p.participantId === store.payerParticipantId" class="ml-2 text-xs bg-[#111111] text-white rounded-full px-2 py-0.5 align-middle">PEMBAYAR</span></h3>
          <span class="font-black text-xl">{{ formatIDR(p.total) }}</span>
        </div>
        <p class="text-xs font-extrabold opacity-80">{{ p.participantId === store.payerParticipantId ? 'Bagian sendiri (pembayar)' : `Bayar ke ${payerName}` }}</p>
        <div class="mt-2 border-t-2 border-dashed border-[#111111]/60 pt-2 space-y-1 text-sm font-bold">
          <template v-for="row in participantRows(p.participantId)" :key="row.label">
            <div class="flex justify-between"><span>{{ row.label }}</span><span>{{ row.value }}</span></div>
          </template>
        </div>
      </article>
    </section>

    <section class="mt-4 brutal rounded-2xl bg-white p-4" aria-label="Info pembayaran">
      <h2 class="font-black">Transfer ke {{ payerName }}</h2>
      <p v-if="hasPaymentInfo" class="mt-1 font-bold">
        {{ providerLabel }}<span v-if="store.paymentInfo.accountName"> a.n. {{ store.paymentInfo.accountName }}</span><br />
        <span class="font-black text-lg">{{ store.paymentInfo.accountValue }}</span>
      </p>
      <p v-else class="mt-1 text-sm font-bold opacity-80">Belum ada info pembayaran. Tanyakan langsung ke {{ payerName }}.</p>
      <button v-if="hasPaymentInfo" type="button" class="brutal-btn mt-3 bg-[#C4B5FD] rounded-xl px-4 py-2.5 font-black text-sm" @click="copyAccount">Salin nomor pembayaran</button>
      <p v-if="copied" class="mt-2 text-sm font-black text-[#15803D]">✓ Tersalin</p>
    </section>

    <template #footer>
      <div v-if="shareUrl && !shareBusy" class="mb-2 brutal-sm bg-white rounded-2xl p-3">
        <p class="text-xs font-extrabold">Link hasil (berlaku s.d. {{ expiresLabel }}) — siapa pun yang punya link dapat melihatnya:</p>
        <div class="mt-2 flex gap-2">
          <input :value="shareUrl" readonly class="flex-1 min-w-0 rounded-lg px-2 py-2 brutal-sm bg-[#FFF7E8] font-bold text-sm" aria-label="Link hasil" @focus="($event.target as HTMLInputElement).select()" />
          <button type="button" class="brutal-btn bg-white rounded-xl px-3 py-2 font-black text-sm" @click="copyShareUrl">Salin</button>
        </div>
        <button type="button" class="mt-2 text-xs font-extrabold text-[#B91C1C] underline underline-offset-2" @click="revokeLink">Cabut link ini</button>
        <p v-if="shareLocalNote" class="mt-1 text-[11px] font-bold opacity-70">Mode lokal (Supabase belum dikonfigurasi): link hanya terbuka di browser ini.</p>
      </div>
      <div class="flex gap-3">
        <BrutalButton variant="white" class="flex-1" :disabled="!store.canFinalize || shareBusy" @click="makeLink">
          {{ shareBusy ? 'Membuat link…' : shareUrl ? 'Buat link baru' : 'Buat link hasil' }}
        </BrutalButton>
        <BrutalButton variant="teal" class="flex-1" :disabled="!store.canFinalize || shareBusy" @click="shareWhatsApp">Share ke WhatsApp</BrutalButton>
      </div>
      <p v-if="!store.canFinalize" class="mt-2 text-center text-xs font-extrabold">Lengkapi semua langkah agar tombol aktif.</p>
      <p v-else-if="shareError" class="mt-2 text-center text-xs font-extrabold text-[#B91C1C]" role="alert">{{ shareError }}</p>
      <p v-else-if="linkCopied" class="mt-1 text-center text-sm font-black text-[#15803D]">✓ Tautan tersalin — tempel ke WhatsApp</p>
      <button type="button" class="mt-2 w-full text-sm font-extrabold underline underline-offset-4" @click="resetAll">Mulai tagihan baru</button>
    </template>
  </WizardShell>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import WizardShell from '@/components/WizardShell.vue';
import BrutalButton from '@/components/BrutalButton.vue';
import { useSessionStore } from '@/stores/session';
import { formatIDR, formatNum, itemColor } from '@/shared/format';
import { createShareLink, persistSession, revokeShareLink, type SharedSessionData } from '@/core/supabase/share';
import { isSupabaseConfigured } from '@/core/supabase/client';

const router = useRouter();
const store = useSessionStore();
const result = computed(() => store.result);
const payerName = computed(() => store.participants.find((p) => p.id === store.payerParticipantId)?.name ?? '—');
const hasPaymentInfo = computed(() => store.paymentInfo.accountValue.trim() !== '');
const providerLabel = computed(() => store.paymentInfo.provider || (store.paymentInfo.type === 'qris' ? 'QRIS' : store.paymentInfo.type === 'ewallet' ? 'E-wallet' : 'Bank'));
const copied = ref(false);
const linkCopied = ref(false);
const shareUrl = ref('');
const shareToken = ref('');
const shareBusy = ref(false);
const shareError = ref('');
const shareLocalNote = ref(false);
const expiresLabel = computed(() =>
  shareUrl.value ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

function participantRows(participantId: string) {
  const p = result.value.participantTotals.find((x) => x.participantId === participantId);
  if (!p) return [];
  const rows: Array<{ label: string; value: string }> = [];
  store.items.forEach((item) => {
    const shares = store.sharesForItem(item.id);
    const mine = shares.find((a) => a.participantId === participantId);
    if (!mine) return;
    const totalUnits = shares.reduce((s, a) => s + a.shareUnits, 0);
    const suffix = shares.length > 1 ? ` (${mine.shareUnits}/${totalUnits})` : '';
    const value = Math.round((item.totalPrice * mine.shareUnits) / totalUnits);
    rows.push({ label: item.name + suffix, value: formatNum(value) });
  });
  if (p.discountTotal) rows.push({ label: 'Diskon', value: `−${formatNum(p.discountTotal)}` });
  if (p.serviceTotal) rows.push({ label: 'Service', value: formatNum(p.serviceTotal) });
  if (p.taxTotal) rows.push({ label: 'Pajak', value: formatNum(p.taxTotal) });
  if (p.roundingTotal) rows.push({ label: 'Pembulatan', value: formatNum(p.roundingTotal) });
  if (p.otherTotal) rows.push({ label: 'Biaya lain', value: formatNum(p.otherTotal) });
  return rows;
}

function summaryText(): string {
  const lines = result.value.participantTotals.map((p) =>
    p.participantId === store.payerParticipantId ? `${p.participantName}: ${formatIDR(p.total)} (pembayar)` : `${p.participantName}: ${formatIDR(p.total)} ke ${payerName.value}`);
  return `Hey! Ini pembagian bill kita.\nTotal bill: ${formatIDR(result.value.grandTotal)}, dibayar ${payerName.value} dulu.\n\n${lines.join('\n')}`;
}

async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); return true; } catch { return false; }
    finally { ta.remove(); }
  }
}
async function copyAccount() { copied.value = await copyText(store.paymentInfo.accountValue); }

function buildShareData(): SharedSessionData {
  const participants = result.value.participantTotals.map((p) => {
    const items = store.items.flatMap((item) => {
      const shares = store.sharesForItem(item.id);
      const mine = shares.find((a) => a.participantId === p.participantId);
      if (!mine) return [];
      const totalUnits = shares.reduce((s, a) => s + a.shareUnits, 0);
      // totalAmount = bagian item untuk peserta ini (dibulatkan terakhir agar konsisten dengan engine)
      return [{
        name: item.name, quantity: item.quantity, unitPrice: item.unitPrice, totalPrice: item.totalPrice,
        totalAmount: Math.round((item.totalPrice * mine.shareUnits) / totalUnits),
        shareUnits: mine.shareUnits, totalUnits,
      }];
    });
    const participant = store.participants.find((x) => x.id === p.participantId);
    return {
      id: p.participantId, name: p.participantName, isHost: participant?.isHost ?? false,
      sortOrder: participant?.sortOrder ?? 0, total: p.total, itemTotal: p.itemTotal,
      discountTotal: p.discountTotal, serviceTotal: p.serviceTotal, taxTotal: p.taxTotal,
      roundingTotal: p.roundingTotal, otherTotal: p.otherTotal, items,
    };
  });
  return {
    merchantName: store.merchantName || 'Tagihan',
    grandTotal: result.value.grandTotal, subtotal: result.value.subtotal,
    discountTotal: result.value.discountTotal, serviceTotal: result.value.serviceTotal,
    taxTotal: result.value.taxTotal, roundingTotal: result.value.roundingTotal, otherTotal: result.value.otherTotal,
    payerName: payerName.value, payerParticipantId: store.payerParticipantId, participants,
    paymentInfo: hasPaymentInfo.value ? { ...store.paymentInfo } : null,
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

async function makeLink() {
  shareError.value = ''; shareBusy.value = true;
  try {
    let sessionId: string | undefined;
    if (isSupabaseConfigured) {
      sessionId = await persistSession({
        merchantName: store.merchantName, items: store.items, participants: store.sortedParticipants,
        assignments: store.assignments, adjustments: store.adjustments, result: result.value,
        payerParticipantId: store.payerParticipantId, paymentInfo: store.paymentInfo,
      });
    }
    const created = await createShareLink(buildShareData(), sessionId);
    shareToken.value = created.token;
    shareUrl.value = created.shareUrl;
    shareLocalNote.value = created.local;
    linkCopied.value = await copyText(created.shareUrl);
  } catch (e) {
    shareError.value = e instanceof Error ? e.message : 'Gagal membuat link.';
  } finally { shareBusy.value = false; }
}

async function copyShareUrl() { linkCopied.value = await copyText(shareUrl.value); }

async function revokeLink() {
  if (!shareToken.value) return;
  if (!window.confirm('Cabut link ini? Guest tidak lagi dapat membuka hasil.')) return;
  try {
    await revokeShareLink(shareToken.value);
    shareUrl.value = ''; shareToken.value = ''; linkCopied.value = false;
  } catch (e) {
    shareError.value = e instanceof Error ? e.message : 'Gagal mencabut link.';
  }
}

async function shareWhatsApp() {
  if (!shareUrl.value) { await makeLink(); if (!shareUrl.value) return; }
  const text = `${summaryText()}\n\nDetail & info transfer: ${shareUrl.value}`;
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
}
function resetAll() {
  store.reset(); store.clearDraft(); router.push('/');
}
</script>
