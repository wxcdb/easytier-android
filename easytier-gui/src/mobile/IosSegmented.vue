<script setup lang="ts">
export interface IosSegmentOption {
  label: string
  value: string | number
}

const props = defineProps<{
  modelValue: string | number
  options: IosSegmentOption[]
  disabled?: boolean
}>()
const emit = defineEmits<{
  (e: 'update:modelValue', value: string | number): void
}>()

function select(value: string | number) {
  if (props.disabled || value === props.modelValue) return
  emit('update:modelValue', value)
}
</script>

<template>
  <div class="ios-segmented" role="tablist">
    <button
      v-for="opt in options"
      :key="String(opt.value)"
      type="button"
      class="ios-segmented-item"
      :class="{ active: opt.value === modelValue }"
      :disabled="disabled"
      role="tab"
      :aria-selected="opt.value === modelValue"
      @click="select(opt.value)"
    >
      {{ opt.label }}
    </button>
  </div>
</template>