<template>
  <WizardShell title="Cek hasil scan" subtitle="Perbaiki item bila ada yang salah" :step="2" back-to="/capture">
    <label class="block">
      <span class="text-sm font-extrabold">Nama merchant</span>
      <input v-model="store.merchantName" class="brutal-sm mt-1 w-full rounded-xl px-3 py-3 bg-white font-bold" placeholder="cth. Kafe Contoh" />
    </label>

    <div class="mt-5 flex items-center justify-between">
      <h2 class="font-black text-lg">Item</h2>
      <span class="text-xs font-extrabold opacity-70">qty × harga satuan = total</span>
    </div>

    <ul class="mt-3 space-y-3">
      <li v-for="(item, idx) in store.items" :key="item.id" class="brutal rounded-2xl p-3" :style="{ background: itemColor(idx) }">
        <div class="flex items-start gap-2">
          <input :value="item.name" class="flex-1 min-w-0 bg-white/70 rounded-lg px-2 py-2 font-extrabold brutal-sm" @input="store.updateItem(item.id, { name: ($event.target as HTMLInputElement).value })" aria-label="Nama item" />
          <button type="button" class="brutal-sm bg-white rounded-lg w-9 h-9 font-black" :aria-label="`Hapus ${item.name}`" @click="confirmRemove(item.id)">×</button>
        </div>
        <div class="mt-2 flex items-center gap-2 text-sm font-bold">
          <input type="number" min="1" :value="item.quantity" class="w-16 bg-white/70 rounded-lg px-2 py-2 brutal-sm text-center" @input="store.updateItem(item.id, { quantity: Math.max(1, parseIDR(($event.target as HTMLInputElement).value) || 1) })" aria-label="Jumlah" />
          <span>×</span>
          <input type="number" min="0" :value="item.unitPrice" class="flex-1 min-w-0 bg-white/70 rounded-lg px-2 py-2 brutal-sm" @input="store.updateItem(item.id, { unitPrice: Math.max(0, parseIDR(($event.target as HTMLInputElement).value)) })" aria-label="Harga satuan" />
          <span class="font-black whitespace-nowrap">{{ formatNum(item.totalPrice) }}</span>
        </div>
        <p v-if="suspectIds.has(item.id)" class="mt-2 text-xs font-black bg-white/80 brutal-sm rounded-lg px-2 py-1 inline-block">⚠ Cek lagi harganya</p>
      </li>
    </ul>

    <p v-if="store.items.length === 0" class="mt-3 brutal-sm bg-white rounded-2xl p-4 font-bold text-sm">Belum ada item. Tambahkan item pertama di bawah.</p>

    <button type="button" class="brutal-btn mt-3 w-full border-dashed bg-white rounded-2xl px-4 py-3 font-black" @click="draftOpen = !draftOpen">
      + Tambah item
    </button>
    <form v-if="draftOpen" class="mt-3 brutal-sm bg-white rounded-2xl p-3 space-y-2" @submit.prevent="submitDraft">
      <input v-model="draftName" required class="w-full rounded-lg px-2 py-2 brutal-sm bg-[#FFF7E8] font-bold" placeholder="Nama item" aria-label="Nama item baru" />
      <div class="flex gap-2">
        <input v-model.number="draftQty" type="number" min="1" class="w-20 rounded-lg px-2 py-2 brutal-sm bg-[#FFF7E8] font-bold text-center" aria-label="Jumlah" />
        <input v-model="draftPriceText" type="text" inputmode="numeric" required class="flex-1 rounded-lg px-2 py-2 brutal-sm bg-[#FFF7E8] font-bold" placeholder="Harga satuan (Rp)" aria-label="Harga satuan" />
      </div>
      <BrutalButton variant="teal" type="submit" class="!py-3">Tambahkan</BrutalButton>
    </form>

    <section class="mt-5 brutal rounded-2xl bg-white p-4" aria-label="Rincian tagihan">
      <div class="space-y-1.5 text-[15px] font-bold">
        <div class="flex justify-between"><span>Subtotal</span><span>{{ formatNum(store.result.subtotal) }}</span></div>
        <div class="flex justify-between text-[#B91C1C]"><span>Diskon</span><span>−{{ formatNum(store.result.discountTotal) }}</span></div>
        <div class="flex justify-between"><span>Service{{ serviceLabel }}</span><span>{{ formatNum(store.result.serviceTotal) }}</span></div>
        <div class="flex justify-between"><span>Pajak{{ taxLabel }}</span><span>{{ formatNum(store.result.taxTotal) }}</span></div>
        <div class="flex justify-between"><span>Pembulatan</span><span>{{ formatNum(store.result.roundingTotal) }}</span></div>
        <div v-if="store.result.otherTotal" class="flex justify-between"><span>Biaya lain</span><span>{{ formatNum(store.result.otherTotal) }}</span></div>
      </div>

      <div class="mt-4 space-y-2">
        <AdjRow label="Diskon" type="discount" />
        <AdjRow label="Service" type="service" />
        <AdjRow label="Pajak" type="tax" />
        <AdjRow label="Pembulatan" type="rounding" />
      </div>

      <label class="mt-3 flex items-center gap-2 text-sm font-extrabold">
        <input v-model="store.priceIncludesTax" type="checkbox" class="w-5 h-5 accent-[#111111]" />
        Harga sudah termasuk pajak
      </label>
      <label class="mt-3 block">
        <span class="text-sm font-extrabold">Total yang tercetak di struk (opsional)</span>
        <input :value="store.printedTotal ?? ''" type="number" min="0" class="brutal-sm mt-1 w-full rounded-xl px-3 py-3 bg-[#FFF7E8] font-bold" placeholder="cth. 156000" @input="setPrinted(($event.target as HTMLInputElement).value)" aria-label="Total struk" />
      </label>
      <p v-if="printedMismatch" class="mt-2 text-sm font-black text-[#B91C1C]" role="alert">
        ⚠ Belum cocok dengan struk — selisih {{ formatIDR(Math.abs(store.result.grandTotal - (store.printedTotal ?? 0))) }}
      </p>
      <p v-else-if="store.printedTotal !== undefined" class="mt-2 text-sm font-black text-[#15803D]">✓ Cocok dengan struk</p>
    </section>

    <template #footer>
      <BrutalButton :disabled="!canReview" @click="router.push('/assign')">
        Lanjut bagi item
        <span class="block text-xs font-bold opacity-80">Rp{{ formatNum(store.result.grandTotal) }} · {{ store.items.length }} item</span>
      </BrutalButton>
      <p v-if="!canReview" class="mt-2 text-center text-xs font-extrabold">Tambahkan minimal 1 item untuk lanjut</p>
    </template>
  </WizardShell>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, ref } from 'vue';
import { useRouter } from 'vue-router';
import WizardShell from '@/components/WizardShell.vue';
import BrutalButton from '@/components/BrutalButton.vue';
import { useSessionStore } from '@/stores/session';
import { formatIDR, formatNum, parseIDR, itemColor } from '@/shared/format';
import type { AdjustmentType } from '@core/calculation/types';

const router = useRouter();
const store = useSessionStore();
const draftOpen = ref(false);
const draftName = ref('');
const draftQty = ref(1);
const draftPriceText = ref('');

const canReview = computed(() => store.items.length > 0);
const printedMismatch = computed(() =>
  store.printedTotal !== undefined && store.result.validation.sumMatchesPrintedTotal === false);
const suspectIds = computed(() =>
  new Set(store.items.filter((i) => i.unitPrice <= 0 || i.quantity <= 0 || i.name.trim() === '').map((i) => i.id)));
const pct = (type: AdjustmentType) => {
  const a = store.getAdjustment(type);
  return a?.calculationType === 'percentage' && a.rateBps ? ` ${a.rateBps / 100}%` : '';
};
const serviceLabel = computed(() => pct('service'));
const taxLabel = computed(() => pct('tax'));

function setPrinted(v: string) {
  store.printedTotal = v === '' ? undefined : Math.max(0, parseIDR(v));
}
function submitDraft() {
  const price = Math.max(0, parseIDR(draftPriceText.value));
  store.addItem(draftName.value.trim(), price, Math.max(1, draftQty.value || 1));
  draftName.value = ''; draftQty.value = 1; draftPriceText.value = ''; draftOpen.value = false;
}
function confirmRemove(id: string) {
  const item = store.items.find((i) => i.id === id);
  if (item && window.confirm(`Hapus item "${item.name}"?`)) store.removeItem(id);
}

// Baris adjustment kecil (% atau Rp) — komponen lokal
const AdjRow = defineComponent({
  props: { label: { type: String, required: true }, type: { type: String as () => AdjustmentType, required: true } },
  setup(props) {
    const adj = computed(() => store.getAdjustment(props.type));
    const mode = computed<'percentage' | 'fixed'>(() => adj.value?.calculationType ?? 'fixed');
    const display = computed(() => {
      if (!adj.value) return '';
      return adj.value.calculationType === 'percentage'
        ? String((adj.value.rateBps ?? 0) / 100)
        : String(adj.value.amount ?? 0);
    });
    function onInput(e: Event) {
      const v = parseFloat((e.target as HTMLInputElement).value.replace(',', '.'));
      if (!Number.isFinite(v) || v === 0) { store.clearAdjustment(props.type); return; }
      store.setAdjustment(props.type, mode.value, props.type === 'discount' ? Math.abs(v) : v);
    }
    function setMode(m: 'percentage' | 'fixed') {
      const cur = adj.value;
      if (!cur) return;
      const val = cur.calculationType === 'percentage' ? (cur.rateBps ?? 0) / 100 : (cur.amount ?? 0);
      store.setAdjustment(props.type, m, val);
    }
    return () => h('div', { class: 'flex items-center gap-2' }, [
      h('span', { class: 'w-24 text-sm font-extrabold' }, props.label),
      h('button', {
        type: 'button',
        class: ['rounded-lg px-2 py-1.5 text-xs font-black brutal-sm', mode.value === 'percentage' ? 'bg-[#F5A623]' : 'bg-white'],
        onClick: () => setMode('percentage'),
      }, '%'),
      h('button', {
        type: 'button',
        class: ['rounded-lg px-2 py-1.5 text-xs font-black brutal-sm', mode.value === 'fixed' ? 'bg-[#F5A623]' : 'bg-white'],
        onClick: () => setMode('fixed'),
      }, 'Rp'),
      h('input', {
        type: 'number',
        step: 'any',
        value: display.value,
        placeholder: '0',
        'aria-label': `${props.label} (${mode.value === 'percentage' ? 'persen' : 'rupiah'})`,
        class: 'flex-1 min-w-0 rounded-lg px-2 py-2 brutal-sm bg-[#FFF7E8] font-bold',
        onInput,
      }),
    ]);
  },
});
</script>
