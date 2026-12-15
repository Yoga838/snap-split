<template>
  <WizardShell title="Siapa makan apa?" :subtitle="subtitle" :step="3" back-to="/review">
    <div class="flex gap-2">
      <button type="button" class="brutal-btn flex-1 bg-[#35C9C0] rounded-xl px-3 py-3 font-black text-sm" :disabled="store.participants.length < 2" @click="store.assignAllToAll()">
        Bagi rata semua
      </button>
      <button type="button" class="brutal-btn bg-white rounded-xl px-3 py-3 font-black text-sm" @click="openAdd = !openAdd">+ Teman</button>
    </div>

    <form v-if="openAdd" class="mt-3 brutal-sm bg-white rounded-2xl p-3 flex gap-2" @submit.prevent="submitParticipant">
      <input v-model="newName" required maxlength="30" class="flex-1 min-w-0 rounded-lg px-2 py-2 brutal-sm bg-[#FFF7E8] font-bold" placeholder="Nama teman" aria-label="Nama peserta baru" />
      <button type="submit" class="brutal-btn bg-[#F5A623] rounded-xl px-4 py-2 font-black text-sm">Tambah</button>
    </form>
    <p v-if="participantError" class="mt-2 text-sm font-black text-[#B91C1C]" role="alert">{{ participantError }}</p>

    <section class="mt-4" aria-label="Kelola peserta">
      <h2 class="font-black">Peserta ({{ store.participants.length }})</h2>
      <ul class="mt-2 space-y-2">
        <li v-for="p in store.sortedParticipants" :key="p.id" class="brutal-sm bg-white rounded-xl px-3 py-2 flex items-center gap-2">
          <span class="brutal-sm rounded-full w-8 h-8 grid place-items-center font-black text-sm shrink-0" :style="{ background: participantColor(p.id) }">{{ initials(p.name) }}</span>
          <input :value="p.name" class="flex-1 min-w-0 bg-transparent font-extrabold" @change="rename(p.id, ($event.target as HTMLInputElement).value)" :aria-label="`Nama ${p.name}`" />
          <span v-if="p.isHost" class="text-[11px] font-black bg-[#F5A623] brutal-sm rounded-full px-2 py-0.5">HOST</span>
          <button v-if="!p.isHost" type="button" class="text-xs font-extrabold underline underline-offset-2" @click="store.setHost(p.id)">jadikan host</button>
          <button type="button" class="brutal-sm bg-white rounded-lg w-8 h-8 font-black shrink-0" :aria-label="`Hapus ${p.name}`" @click="removeParticipant(p.id)">×</button>
        </li>
      </ul>
      <p v-if="store.participants.length < 2" class="mt-2 text-sm font-black text-[#B91C1C]">Minimal 2 peserta untuk lanjut.</p>
    </section>

    <section class="mt-5 space-y-3" aria-label="Pembagian item">
      <article v-for="(item, idx) in store.items" :key="item.id" class="brutal rounded-2xl p-3" :style="{ background: itemColor(idx) }">
        <div class="flex items-baseline justify-between gap-2">
          <h3 class="font-black text-[16px] leading-tight">{{ item.name }}</h3>
          <span class="font-black">{{ formatNum(item.totalPrice) }}</span>
        </div>
        <p class="text-xs font-extrabold opacity-80">{{ item.quantity }} × {{ formatNum(item.unitPrice) }}</p>
        <p class="mt-1 text-xs font-bold bg-white/70 rounded-lg px-2 py-1 inline-block">
          {{ sharesText(item.id) }}
        </p>
        <div class="mt-2 flex flex-wrap gap-2">
          <template v-for="p in store.sortedParticipants" :key="p.id">
            <button
              v-if="unitsFor(item.id, p.id) === 0"
              type="button"
              class="brutal-sm bg-white rounded-full px-3 py-1.5 text-sm font-extrabold"
              :aria-pressed="false"
              @click="store.toggleParticipantOnItem(item.id, p.id)"
            >{{ p.name }}</button>
            <span v-else class="flex items-center gap-1">
              <button type="button" class="brutal-sm bg-[#111111] text-white rounded-full px-3 py-1.5 text-sm font-black" @click="store.toggleParticipantOnItem(item.id, p.id)">✓ {{ p.name }}</button>
              <input
                type="number" min="1" max="99" :value="unitsFor(item.id, p.id)"
                class="w-12 rounded-full px-2 py-1.5 brutal-sm bg-white text-center text-sm font-black"
                :aria-label="`Share ${p.name} untuk ${item.name}`"
                @input="store.setShare(item.id, p.id, Math.max(1, parseIDR(($event.target as HTMLInputElement).value) || 1))"
              />
            </span>
          </template>
        </div>
        <p class="mt-1 text-[11px] font-bold opacity-70">Angka di samping nama = jumlah share (custom share). Ketuk nama untuk batal.</p>
      </article>
      <p v-if="store.items.length === 0" class="brutal-sm bg-white rounded-2xl p-4 font-bold text-sm">Belum ada item. Kembali ke langkah review untuk menambah item.</p>
    </section>

    <template #footer>
      <div v-if="store.unassignedItems.length" class="mb-2 mx-auto w-fit bg-[#FDE68A] brutal-sm rounded-full px-3 py-1 text-xs font-black">
        ⚠ {{ store.unassignedItems.length }} item belum dibagi
      </div>
      <BrutalButton variant="white" :disabled="!canContinue" @click="router.push('/adjust')">Lanjut</BrutalButton>
      <p v-if="blockedReason" class="mt-2 text-center text-xs font-extrabold">{{ blockedReason }}</p>
    </template>
  </WizardShell>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import WizardShell from '@/components/WizardShell.vue';
import BrutalButton from '@/components/BrutalButton.vue';
import { useSessionStore } from '@/stores/session';
import { formatNum, parseIDR, itemColor } from '@/shared/format';

const router = useRouter();
const store = useSessionStore();
const openAdd = ref(false);
const newName = ref('');
const participantError = ref('');

const subtitle = computed(() => `${store.participants.length} orang · ${store.items.length} item`);
const blockedReason = computed(() => {
  if (store.participants.length < 2) return 'Tambahkan minimal 2 peserta.';
  if (store.unassignedItems.length) return 'Semua item harus dibagi sebelum lanjut.';
  return '';
});
const canContinue = computed(() => !blockedReason.value);

function participantColor(id: string) { return itemColor(Math.max(0, store.sortedParticipants.findIndex((p) => p.id === id))); }
function initials(name: string) { return name.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?'; }
function unitsFor(itemId: string, participantId: string) {
  return store.sharesForItem(itemId).find((a) => a.participantId === participantId)?.shareUnits ?? 0;
}
function sharesText(itemId: string) {
  const shares = store.sharesForItem(itemId);
  if (!shares.length) return 'Belum dibagi ke siapa pun';
  return shares.map((a) => {
    const p = store.participants.find((x) => x.id === a.participantId);
    return `${p?.name ?? '?'} (${a.shareUnits})`;
  }).join(' + ');
}
function rename(id: string, value: string) {
  const before = store.participants.find((p) => p.id === id)?.name;
  store.renameParticipant(id, value);
  const after = store.participants.find((p) => p.id === id)?.name;
  if (value.trim() && before !== after && value.trim().toLowerCase() !== after?.toLowerCase()) {
    participantError.value = 'Nama sudah dipakai peserta lain.';
  } else participantError.value = '';
}
function submitParticipant() {
  participantError.value = '';
  const created = store.addParticipant(newName.value);
  if (!created) { participantError.value = 'Nama wajib diisi dan harus unik.'; return; }
  newName.value = ''; openAdd.value = false;
}
function removeParticipant(id: string) {
  const p = store.participants.find((x) => x.id === id);
  if (!p) return;
  const hasShares = store.assignments.some((a) => a.participantId === id);
  const isPayer = store.payerParticipantId === id;
  if ((hasShares || isPayer) && !window.confirm(`Hapus ${p.name}? Pembagian itemnya ikut terhapus.`)) return;
  store.removeParticipant(id);
}
</script>
