<template>
  <div class="min-h-[100dvh] flex flex-col">
    <header class="bg-[#35C9C0] border-b-[3px] border-[#111111] px-5 pt-6 pb-6">
      <p class="font-courgette text-[26px] leading-none">SnapSplit</p>
      <h1 class="mt-3 text-[28px] font-black leading-tight">Kamu yang mana?</h1>
      <p v-if="data" class="text-sm font-bold opacity-80">{{ data.merchantName }} · total bill {{ formatIDR(data.grandTotal) }}</p>
    </header>

    <main class="flex-1 px-4 py-5">
      <div class="brutal-sm bg-white rounded-2xl p-4 font-bold text-sm" role="alert" v-if="error">{{ error }}</div>
      <div class="brutal-sm bg-white rounded-2xl p-4 font-bold text-sm" v-else-if="loading">Memuat tagihan…</div>

      <template v-else-if="data">
        <div class="flex gap-2" role="tablist" aria-label="Pilih peserta">
          <button
            v-for="p in selectableParticipants" :key="p.id" type="button" role="tab"
            :aria-selected="selectedId === p.id"
            class="brutal-btn flex-1 rounded-full px-3 py-2.5 font-black text-sm"
            :class="selectedId === p.id ? 'bg-[#111111] text-white' : 'bg-white'"
            @click="selectedId = p.id"
          >{{ p.name }}</button>
        </div>

        <section v-if="selected" class="mt-4 space-y-3">
          <div class="brutal rounded-2xl bg-[#F5A623] p-4">
            <p class="text-sm font-extrabold">{{ selected.name }} bayar ke {{ data.payerName }}</p>
            <p class="text-[34px] leading-none font-black mt-1">{{ formatIDR(selected.total) }}</p>
            <p class="text-sm font-bold opacity-80 mt-1">{{ data.merchantName }} · total bill {{ formatIDR(data.grandTotal) }}</p>
          </div>

          <div v-if="data.paymentInfo" class="brutal-sm bg-white rounded-2xl p-4">
            <p class="font-bold text-sm">Transfer ke {{ paymentProvider }} a.n. {{ data.paymentInfo.accountName || data.payerName }}</p>
            <p class="font-black text-lg mt-1 break-all">{{ data.paymentInfo.accountValue }}</p>
            <button type="button" class="brutal-btn mt-3 bg-[#C4B5FD] rounded-xl px-4 py-2.5 font-black text-sm" @click="copyAccount">Salin nomor rekening</button>
            <p v-if="copied" class="mt-2 text-sm font-black text-[#15803D]">✓ Tersalin</p>
          </div>
          <p v-else class="brutal-sm bg-white rounded-2xl p-4 font-bold text-sm">Belum ada info pembayaran. Minta langsung ke {{ data.payerName }}.</p>

          <div class="brutal-sm bg-white rounded-2xl p-4">
            <h2 class="font-courgette text-[20px]">Rinciannya</h2>
            <div class="mt-2 space-y-1 text-[15px] font-bold">
              <div v-for="row in selectedRows" :key="row.label" class="flex justify-between"><span>{{ row.label }}</span><span>{{ row.value }}</span></div>
            </div>
          </div>
        </section>
      </template>
    </main>

    <footer class="px-5 pb-6 text-center">
      <p class="text-xs font-bold opacity-70">Tautan berlaku hingga {{ expiresLabel }} · Tanpa akun · Dibuat dengan SnapSplit</p>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { fetchSharedSession, type SharedSessionData, type SharePayloadParticipant } from '@/core/supabase/share';
import { formatIDR, formatNum } from '@/shared/format';

const route = useRoute();
const data = ref<SharedSessionData | null>(null);
const error = ref('');
const loading = ref(true);
const selectedId = ref('');
const copied = ref(false);

const selectableParticipants = computed(() => data.value?.participants ?? []);
const selected = computed<SharePayloadParticipant | undefined>(() =>
  data.value ? data.value.participants.find((p) => p.id === selectedId.value) : undefined);
const paymentProvider = computed(() => {
  const p = data.value?.paymentInfo;
  if (!p) return '';
  return p.provider || (p.type === 'qris' ? 'QRIS' : p.type === 'ewallet' ? 'E-wallet' : 'Bank');
});
const expiresLabel = computed(() => {
  if (!data.value) return '—';
  return new Date(data.value.expiresAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
});
const selectedRows = computed(() => {
  const out: Array<{ label: string; value: string }> = [];
  const sel = selected.value;
  const d = data.value;
  if (!sel || !d) return out;
  sel.items.forEach((it) => {
    const suffix = it.totalUnits > 1 ? ` (${it.shareUnits}/${it.totalUnits})` : '';
    out.push({ label: it.name + suffix, value: formatNum(it.totalAmount) });
  });
  if (sel.discountTotal) out.push({ label: 'Diskon', value: `−${formatNum(sel.discountTotal)}` });
  if (sel.serviceTotal) out.push({ label: 'Service', value: formatNum(sel.serviceTotal) });
  if (sel.taxTotal) out.push({ label: 'Pajak', value: formatNum(sel.taxTotal) });
  if (sel.roundingTotal) out.push({ label: 'Pembulatan', value: formatNum(sel.roundingTotal) });
  if (sel.otherTotal) out.push({ label: 'Biaya lain', value: formatNum(sel.otherTotal) });
  return out;
});

onMounted(async () => {
  const token = String(route.params.token ?? '');
  if (!token) { error.value = 'Tautan tidak valid.'; loading.value = false; return; }
  try {
    data.value = await fetchSharedSession(token);
    selectedId.value = data.value.participants.find((p) => p.id !== data.value!.payerParticipantId)?.id
      ?? data.value.participants[0]?.id ?? '';
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Tautan tidak dapat dibuka.';
  } finally { loading.value = false; }
});

async function copyAccount() {
  if (!data.value?.paymentInfo) return;
  try { await navigator.clipboard.writeText(data.value.paymentInfo.accountValue); copied.value = true; }
  catch { /* clipboard unavailable */ }
}
</script>
