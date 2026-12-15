<template>
  <WizardShell title="Siapa yang membayar?" subtitle="Yang menalangi tagihan di kasir" :step="5" back-to="/adjust">
    <section aria-label="Pilih pembayar">
      <h2 class="font-black text-lg">Pembayar</h2>
      <div class="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Pembayar">
        <button
          v-for="p in store.sortedParticipants" :key="p.id" type="button" role="radio"
          :aria-checked="store.payerParticipantId === p.id"
          class="brutal-btn rounded-2xl px-3 py-3 font-black"
          :class="store.payerParticipantId === p.id ? 'bg-[#111111] text-white' : 'bg-white'"
          @click="store.payerParticipantId = p.id"
        >{{ store.payerParticipantId === p.id ? '✓ ' : '' }}{{ p.name }}</button>
      </div>
      <p v-if="!store.payerParticipantId" class="mt-2 text-sm font-black text-[#B91C1C]">Pilih pembayar sebelum lanjut.</p>
    </section>

    <section class="mt-5 brutal rounded-2xl bg-white p-4" aria-label="Info pembayaran">
      <h2 class="font-black">Info pembayaran <span class="text-sm font-bold opacity-70">(opsional)</span></h2>
      <div class="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Jenis pembayaran">
        <button v-for="t in types" :key="t.value" type="button" role="radio" :aria-checked="store.paymentInfo.type === t.value"
          class="brutal-sm rounded-xl px-2 py-2 text-sm font-black"
          :class="store.paymentInfo.type === t.value ? 'bg-[#F5A623]' : 'bg-white'"
          @click="store.paymentInfo.type = t.value">{{ t.label }}</button>
      </div>
      <div class="mt-3 space-y-2">
        <input v-model="store.paymentInfo.provider" class="w-full rounded-xl px-3 py-3 brutal-sm bg-[#FFF7E8] font-bold" placeholder="Penyedia, cth. BCA / DANA / GoPay" aria-label="Penyedia" />
        <input v-model="store.paymentInfo.accountName" class="w-full rounded-xl px-3 py-3 brutal-sm bg-[#FFF7E8] font-bold" placeholder="Atas nama" aria-label="Atas nama" />
        <input v-model="store.paymentInfo.accountValue" class="w-full rounded-xl px-3 py-3 brutal-sm bg-[#FFF7E8] font-bold"
          :placeholder="store.paymentInfo.type === 'qris' ? 'Teks isi QRIS (bukan foto)' : 'Nomor rekening / e-wallet'" aria-label="Nomor pembayaran" />
      </div>
      <p class="mt-3 text-sm font-bold bg-[#FDE68A] brutal-sm rounded-xl px-3 py-2">
        ⚠ Siapa pun yang memiliki link dapat melihat info pembayaran ini. Jangan isi data sensitif yang tidak ingin dibagikan.
      </p>
    </section>

    <section v-if="store.payerParticipantId" class="mt-4 brutal rounded-2xl bg-[#35C9C0] p-4">
      <p class="text-sm font-extrabold">Pratinjau pesan untuk teman:</p>
      <p class="mt-1 font-black text-[17px] leading-snug">{{ sharePreview }}</p>
    </section>

    <template #footer>
      <BrutalButton :disabled="!store.payerParticipantId" @click="router.push('/summary')">Lanjut ke ringkasan</BrutalButton>
    </template>
  </WizardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import WizardShell from '@/components/WizardShell.vue';
import BrutalButton from '@/components/BrutalButton.vue';
import { useSessionStore } from '@/stores/session';
import { formatIDR } from '@/shared/format';

const router = useRouter();
const store = useSessionStore();
const types = [
  { value: 'bank' as const, label: '🏦 Bank' },
  { value: 'ewallet' as const, label: '👛 E-Wallet' },
  { value: 'qris' as const, label: 'QRIS' },
];
const payer = computed(() => store.participants.find((p) => p.id === store.payerParticipantId));
const sharePreview = computed(() => {
  if (!payer.value) return '';
  const lines = store.result.participantTotals
    .filter((p) => p.participantId !== payer.value!.id)
    .map((p) => `${p.participantName}: ${formatIDR(p.total)} ke ${payer.value!.name}`);
  return `Total bill: ${formatIDR(store.result.grandTotal)}, dibayar ${payer.value.name} dulu. ` + lines.join('. ');
});
</script>
