<template>
  <header class="bg-[#F5A623] border-b-[3px] border-[#111111] px-4 pt-4 pb-5">
    <div class="flex items-center justify-between">
      <button type="button" aria-label="Kembali" class="brutal-btn bg-white w-10 h-10 rounded-xl text-xl leading-none grid place-items-center" @click="$emit('back')">←</button>
      <span class="text-xs font-extrabold tracking-wide">Langkah {{ step }} dari {{ total }}</span>
    </div>
    <h1 class="mt-4 text-[28px] leading-tight font-black">{{ title }}</h1>
    <p v-if="subtitle" class="mt-1 text-sm font-bold opacity-80">{{ subtitle }}</p>
  </header>
</template>
<script setup lang="ts">
withDefaults(defineProps<{ title: string; subtitle?: string; step: number; total?: number }>(), { total: 7 });
defineEmits<{ back: [] }>();
</script>
