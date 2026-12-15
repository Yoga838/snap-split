<template>
  <WizardShell title="Biaya & penyesuaian" subtitle="Sesuaikan dengan yang tercetak di struk" :step="4" back-to="/assign">
    <section class="brutal rounded-2xl bg-white p-4">
      <h2 class="font-black">Alokasi adjustment</h2>
      <p class="mt-1 text-sm font-bold opacity-80">Default proporsional terhadap subtotal item tiap peserta. Host dapat mengubah nominal agar sama dengan struk.</p>
      <div class="mt-3 space-y-1.5 text-[15px] font-bold">
        <div class="flex justify-between"><span>Subtotal</span><span>{{ formatNum(result.subtotal) }}</span></div>
        <div class="flex justify-between text-[#B91C1C]"><span>Diskon</span><span>−{{ formatNum(result.discountTotal) }}</span></div>
        <div class="flex justify-between"><span>Service</span><span>{{ formatNum(result.serviceTotal) }}</span></div>
        <div class="flex justify-between"><span>Pajak{{ store.priceIncludesTax ? ' (termasuk di harga, tidak ditambah)' : '' }}</span><span>{{ formatNum(result.taxTotal) }}</span></div>
        <div class="flex justify-between"><span>Pembulatan</span><span>{{ formatNum(result.roundingTotal) }}</span></div>
        <div class="flex justify-between"><span>Biaya lain</span><span>{{ formatNum(result.otherTotal) }}</span></div>
        <div class="flex justify-between border-t-2 border-dashed border-[#111111] pt-2"><span class="font-black">Grand total</span><span class="font-black">{{ formatIDR(result.grandTotal) }}</span></div>
      </div>
      <p v-if="printedMismatch" class="mt-2 text-sm font-black text-[#B91C1C]" role="alert">⚠ Grand total belum cocok dengan total struk ({{ formatIDR(store.printedTotal ?? 0) }}).</p>
      <p v-else-if="store.printedTotal !== undefined" class="mt-2 text-sm font-black text-[#15803D]">✓ Cocok dengan struk</p>
      <p class="mt-2 text-xs font-bold opacity-70">Ubah diskon / service / pajak / pembulatan di langkah “Cek hasil scan”.</p>
    </section>

    <section class="mt-4 brutal rounded-2xl bg-white p-4" aria-label="Biaya lain">
      <div class="flex items-center justify-between">
        <h2 class="font-black">Biaya lain</h2>
        <button type="button" class="brutal-btn bg-[#F5A623] rounded-xl px-3 py-2 text-sm font-black" @click="addOther">+ Tambah</button>
      </div>
      <ul class="mt-3 space-y-2">
        <li v-for="adj in otherAdjs" :key="adj.id" class="flex items-center gap-2">
          <span class="w-24 text-sm font-extrabold">Biaya lain</span>
          <input type="number" min="0" :value="adj.amount ?? ''" placeholder="0" class="flex-1 min-w-0 rounded-lg px-2 py-2 brutal-sm bg-[#FFF7E8] font-bold" :aria-label="`Nominal biaya lain`" @input="setOtherAmount(adj.id, ($event.target as HTMLInputElement).value)" />
          <button type="button" class="brutal-sm bg-white rounded-lg w-9 h-9 font-black" :aria-label="`Hapus biaya lain`" @click="store.adjustments = store.adjustments.filter((a) => a.id !== adj.id)">×</button>
        </li>
      </ul>
      <p v-if="!otherAdjs.length" class="mt-2 text-sm font-bold opacity-70">Belum ada. Contoh: ongkir, tip, biaya takeaway.</p>
    </section>

    <section class="mt-4 brutal rounded-2xl p-4" style="background:#C4B5FD" aria-label="Pratinjau alokasi">
      <h2 class="font-black">Pratinjau alokasi per peserta</h2>
      <ul class="mt-2 space-y-1.5 text-[15px] font-bold">
        <li v-for="p in result.participantTotals" :key="p.participantId" class="flex justify-between bg-white/70 rounded-lg px-3 py-2 brutal-sm">
          <span>{{ p.participantName }}</span><span class="font-black">{{ formatIDR(p.total) }}</span>
        </li>
      </ul>
      <p class="mt-2 text-xs font-bold">Basis: proporsional terhadap subtotal item peserta. Alokasi manual penuh tersedia di P1.</p>
    </section>

    <template #footer>
      <BrutalButton :disabled="printedMismatch" @click="router.push('/pay')">
        Lanjut pilih pembayaran
      </BrutalButton>
      <p v-if="printedMismatch" class="mt-2 text-center text-xs font-extrabold">Perbaiki di langkah review agar cocok dengan total struk.</p>
    </template>
  </WizardShell>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import WizardShell from '@/components/WizardShell.vue';
import BrutalButton from '@/components/BrutalButton.vue';
import { useSessionStore } from '@/stores/session';
import { formatIDR, formatNum, parseIDR, uid } from '@/shared/format';

const router = useRouter();
const store = useSessionStore();
const result = computed(() => store.result);
const otherAdjs = computed(() => store.adjustments.filter((a) => a.type === 'other'));
const printedMismatch = computed(() =>
  store.printedTotal !== undefined && result.value.validation.sumMatchesPrintedTotal === false);

function addOther() {
  store.adjustments.push({ id: uid(), type: 'other', calculationType: 'fixed', allocationMethod: 'proportional', amount: 0 });
}
function setOtherAmount(id: string, value: string) {
  const adj = store.adjustments.find((a) => a.id === id);
  if (adj) adj.amount = Math.max(0, parseIDR(value));
}
</script>
