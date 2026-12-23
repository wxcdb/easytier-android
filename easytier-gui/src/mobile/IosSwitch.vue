<script setup lang="ts">
const props = defineProps<{
  modelValue?: boolean
  disabled?: boolean
}>()
const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void
}>()

function toggle() {
  if (props.disabled) return
  emit('update:modelValue', !props.modelValue)
}
</script>

<template>
  <button
    type="button"
    class="ios-switch"
    :class="{ on: !!modelValue }"
    role="switch"
    :aria-checked="!!modelValue"
    :disabled="disabled"
    @click.stop="toggle"
  >
    <span class="ios-switch-knob" />
  </button>
</template>