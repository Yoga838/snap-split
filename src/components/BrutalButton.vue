<template>
  <button :type="type" class="brutal-btn w-full rounded-2xl px-5 py-4 font-black text-[17px]" :class="variantClass" :disabled="disabled" @click="$emit('click')">
    <slot />
  </button>
</template>
<script setup lang="ts">
import { computed } from 'vue';
const props = withDefaults(defineProps<{ variant?: 'orange' | 'teal' | 'white' | 'danger'; disabled?: boolean; type?: 'button' | 'submit' | 'reset' }>(), { variant: 'orange', type: 'button' });
defineEmits<{ click: [] }>();
const variantClass = computed(() => ({
  orange: 'bg-[#F5A623] text-[#111111]',
  teal: 'bg-[#35C9C0] text-[#111111]',
  white: 'bg-white text-[#111111]',
  danger: 'bg-[#F87171] text-[#111111]',
}[props.variant]));
</script>
