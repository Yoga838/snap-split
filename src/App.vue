<template>
  <div class="mx-auto w-full max-w-[430px] min-h-[100dvh] bg-[#FFF7E8] font-nunito text-[#111111] sm:border-x-[3px] sm:border-[#111111]">
    <RouterView />
  </div>
</template>
<script setup lang="ts">
import { RouterView } from 'vue-router';
</script>
