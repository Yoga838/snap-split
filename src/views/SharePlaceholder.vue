<template>
  <WizardShell title="Tautan hasil" subtitle="Halaman publik menyusul di Phase 3" :step="7" back-to="/summary">
    <div class="brutal rounded-2xl bg-white p-4">
      <p class="font-bold">Guest dapat membuka hasil tanpa akun mulai **Phase 3 (Supabase + share token)**.</p>
      <p class="mt-2 text-sm font-bold opacity-80">Untuk sekarang, bagikan teks ringkasan dari halaman ringkasan lewat WhatsApp / salin link.</p>
    </div>
    <BrutalButton class="mt-4" @click="router.push('/summary')">Kembali ke ringkasan</BrutalButton>
  </WizardShell>
</template>
<script setup lang="ts">
import { useRouter } from 'vue-router';
import WizardShell from '@/components/WizardShell.vue';
import BrutalButton from '@/components/BrutalButton.vue';
const router = useRouter();
</script>
