<template>
  <div class="min-h-[100dvh] flex flex-col">
    <header class="bg-[#F5A623] border-b-[3px] border-[#111111] px-5 pt-6 pb-7">
      <p class="font-courgette text-[30px] leading-none">SnapSplit</p>
      <h1 class="mt-5 text-[42px] leading-[1.05] font-black">Snap. Split.<br />Done.</h1>
      <p class="mt-3 text-[16px] font-bold">Foto struknya, bagi itemnya, kirim link-nya.</p>
    </header>

    <main class="flex-1 px-4 py-5">
      <h2 class="font-courgette text-[24px]">Cara kerjanya</h2>
      <ol class="mt-3 space-y-3">
        <li v-for="(s, i) in steps" :key="s.title" class="brutal rounded-2xl p-4 flex items-start gap-3" :style="{ background: s.color }">
          <span class="brutal-sm bg-white rounded-full w-9 h-9 shrink-0 grid place-items-center font-black text-[18px]">{{ i + 1 }}</span>
          <span>
            <span class="block font-black text-[17px] leading-tight">{{ s.title }}</span>
            <span class="block text-[14px] font-bold opacity-80">{{ s.desc }}</span>
          </span>
        </li>
      </ol>

      <button v-if="hasDraft" type="button" class="brutal-btn mt-5 w-full bg-white rounded-2xl px-5 py-4 font-black" @click="resume">
        Lanjutkan draft terakhir
      </button>
      <button type="button" class="brutal-btn mt-5 w-full bg-[#35C9C0] rounded-2xl px-5 py-4 font-black text-[18px]" @click="start">
        Start Splitting
      </button>
      <button type="button" class="mt-3 w-full text-sm font-extrabold underline underline-offset-4" @click="loadExample">
        Lihat contoh (Kafe Contoh · Rp156.000)
      </button>
    </main>

    <footer class="px-5 pb-6 pt-2 text-center">
      <p class="text-[13px] font-bold">Tanpa akun · Foto struk tidak diunggah</p>
      <nav class="mt-2 flex items-center justify-center gap-6 text-[14px] font-extrabold">
        <a href="https://github.com" target="_blank" rel="noreferrer">GitHub</a>
        <span aria-hidden="true">·</span>
        <RouterLink to="/capture">Privasi</RouterLink>
      </nav>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { useSessionStore } from '@/stores/session';

const router = useRouter();
const store = useSessionStore();
const hasDraft = ref(false);
onMounted(() => { hasDraft.value = store.restoreDraft(); });

const steps = [
  { title: 'Foto struk', desc: 'Dibaca langsung di HP kamu', color: '#C4B5FD' },
  { title: 'Bagi item', desc: 'Siapa makan apa, tinggal tap', color: '#FBCFE8' },
  { title: 'Share link', desc: 'Teman buka tanpa akun', color: '#FDBA74' },
];

function start() { store.reset(); store.clearDraft(); router.push('/capture'); }
function resume() { router.push(store.items.length && store.participants.length >= 2 ? '/assign' : '/review'); }
function loadExample() { store.loadExample(); router.push('/summary'); }
</script>
