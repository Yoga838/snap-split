<template>
  <div class="min-h-[100dvh] flex flex-col">
    <StepHeader :title="title" :subtitle="subtitle" :step="step" :total="total" @back="goBack" />
    <main class="flex-1 px-4 py-4 pb-40">
      <slot />
    </main>
    <footer class="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] bg-white/90 backdrop-blur border-t-[3px] border-[#111111]">
      <slot name="footer" />
    </footer>
  </div>
</template>
<script setup lang="ts">
import { useRouter } from 'vue-router';
import StepHeader from './StepHeader.vue';
const router = useRouter();
const props = withDefaults(defineProps<{ title: string; subtitle?: string; step: number; total?: number; backTo?: string }>(), { total: 7 });
function goBack() { if (props.backTo) router.push(props.backTo); else router.back(); }
</script>
