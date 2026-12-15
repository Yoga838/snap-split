<template>
  <WizardShell title="Foto struk" subtitle="Foto tidak diunggah — diproses di perangkat ini" :step="1" back-to="/">
    <div v-if="error" class="brutal-sm bg-[#FECACA] rounded-2xl p-4 font-bold text-sm" role="alert">{{ error }}</div>

    <div v-if="!previewUrl" class="mt-4 space-y-3">
      <label class="brutal-btn bg-[#F5A623] rounded-2xl px-5 py-5 font-black text-center block cursor-pointer">
        📷 Ambil foto lewat kamera
        <input ref="cameraInput" type="file" accept="image/*" capture="environment" class="hidden" @change="onPick" />
      </label>
      <label class="brutal-btn bg-white rounded-2xl px-5 py-5 font-black text-center block cursor-pointer">
        🖼️ Pilih dari galeri
        <input ref="galleryInput" type="file" accept="image/*" class="hidden" @change="onPick" />
      </label>
      <div class="brutal-sm bg-white rounded-2xl p-4 text-sm font-bold space-y-1">
        <p>• Foto struk diproses lokal di browser dengan Tesseract.js, tidak pernah dikirim ke server.</p>
        <p>• Setelah scan, kamu tetap wajib cek & perbaiki item bila ada yang meleset.</p>
      </div>
      <button type="button" class="brutal-btn bg-white rounded-2xl px-5 py-4 font-black w-full" @click="skipToManual">Tanpa foto — isi manual saja</button>
    </div>

    <div v-else class="mt-4 space-y-3">
      <img :src="previewUrl" alt="Pratinjau struk" class="brutal rounded-2xl w-full max-h-[46vh] object-contain bg-white" />
      <p class="text-sm font-bold opacity-80">{{ fileName }} · {{ (fileSize / 1024).toFixed(0) }} KB</p>

      <div v-if="scanning" class="brutal-sm bg-white rounded-2xl p-4 space-y-2">
        <div class="flex justify-between text-sm font-black">
          <span>Membaca struk…</span>
          <span>{{ progress }}%</span>
        </div>
        <div class="h-3 w-full rounded-full border-2 border-[#111111] bg-[#FFF7E8] overflow-hidden">
          <div class="h-full bg-[#35C9C0] transition-all duration-200" :style="{ width: `${progress}%` }" />
        </div>
        <button type="button" class="text-xs font-extrabold underline underline-offset-2" @click="cancelScan">Batalkan & isi manual</button>
      </div>
      <p v-else class="text-sm font-bold bg-white brutal-sm rounded-xl px-3 py-2">
        Foto siap. Ketuk <strong>Scan struk</strong> untuk membaca item otomatis, atau langsung isi manual.
      </p>
    </div>

    <template #footer>
      <div v-if="previewUrl" class="flex gap-2">
        <button type="button" class="brutal-btn bg-white rounded-2xl px-4 py-4 font-black" :disabled="scanning" @click="resetPick">Ganti</button>
        <BrutalButton class="flex-1" variant="teal" :disabled="scanning" @click="runScan">
          {{ scanning ? `Memindai ${progress}%` : 'Scan struk' }}
        </BrutalButton>
      </div>
      <button v-if="previewUrl && !scanning" type="button" class="mt-2 w-full text-sm font-extrabold underline underline-offset-4" @click="skipToManual">
        Lewati scan, isi manual saja
      </button>
      <BrutalButton v-if="!previewUrl" @click="skipToManual">Lanjut isi manual</BrutalButton>
    </template>
  </WizardShell>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { useRouter } from 'vue-router';
import WizardShell from '@/components/WizardShell.vue';
import BrutalButton from '@/components/BrutalButton.vue';
import { createOcrSession, type OcrSession } from '@/core/ocr/worker';
import { useSessionStore } from '@/stores/session';

const router = useRouter();
const store = useSessionStore();
const selectedFile = ref<File | null>(null);
const previewUrl = ref('');
const fileName = ref('');
const fileSize = ref(0);
const error = ref('');
const scanning = ref(false);
const progress = ref(0);
let ocrSession: OcrSession | null = null;
const MAX_BYTES = 10 * 1024 * 1024;

function onPick(e: Event) {
  error.value = '';
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { error.value = 'Format tidak didukung. Pakai JPEG, PNG, atau WebP.'; return; }
  if (file.size > MAX_BYTES) { error.value = 'Ukuran file melebihi 10 MB. Pilih foto yang lebih kecil.'; return; }
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
  selectedFile.value = file;
  previewUrl.value = URL.createObjectURL(file);
  fileName.value = file.name; fileSize.value = file.size;
}

function resetPick() {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
  selectedFile.value = null; previewUrl.value = ''; fileName.value = ''; fileSize.value = 0; error.value = '';
}

async function runScan() {
  if (!selectedFile.value || scanning.value) return;
  error.value = '';
  scanning.value = true;
  progress.value = 0;
  ocrSession = createOcrSession();
  try {
    const parsed = await ocrSession.run(selectedFile.value, (pct) => { progress.value = pct; });
    store.reset();
    if (parsed.merchantName) store.merchantName = parsed.merchantName;
    parsed.items.forEach((it) => store.addItem(it.name, it.unitPrice, it.quantity));
    parsed.adjustments.forEach((adj) => store.setAdjustment(adj.type, 'fixed', adj.amount));
    if (parsed.printedTotal) store.printedTotal = parsed.printedTotal;
    if (parsed.items.length === 0) {
      error.value = 'Tidak ada item terbaca dari foto ini. Coba foto ulang yang lebih terang, atau isi manual.';
      return;
    }
    router.push('/review');
  } catch (e) {
    if (scanning.value) {
      error.value = e instanceof Error ? e.message : 'Gagal membaca struk. Silakan isi manual.';
    }
  } finally {
    scanning.value = false;
    ocrSession = null;
  }
}

async function cancelScan() {
  scanning.value = false;
  await ocrSession?.cancel();
  ocrSession = null;
  router.push('/review');
}

function skipToManual() { router.push('/review'); }

onBeforeUnmount(() => {
  void ocrSession?.cancel();
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
});
</script>
