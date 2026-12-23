<script setup lang="ts">
import { ref } from 'vue'

const props = defineProps<{
  modelValue: string[]
  placeholder?: string
  disabled?: boolean
}>()
const emit = defineEmits<{
  (e: 'update:modelValue', value: string[]): void
}>()

const draft = ref('')

function add() {
  if (props.disabled) return
  const parts = draft.value
    .split(/[\s,，;；]+/)
    .map(v => v.trim())
    .filter(v => v.length > 0)
  if (!parts.length) return
  const next = [...(props.modelValue ?? [])]
  for (const part of parts) {
    if (!next.includes(part)) next.push(part)
  }
  draft.value = ''
  emit('update:modelValue', next)
}

function remove(index: number) {
  if (props.disabled) return
  const next = [...(props.modelValue ?? [])]
  next.splice(index, 1)
  emit('update:modelValue', next)
}

function onBackspace() {
  if (draft.value.length === 0 && (props.modelValue ?? []).length > 0) {
    remove(props.modelValue.length - 1)
  }
}
</script>

<template>
  <div class="ios-stack">
    <div v-if="(modelValue ?? []).length" class="ios-chips">
      <span v-for="(item, index) in modelValue" :key="`${item}-${index}`" class="ios-chip">
        {{ item }}
        <button v-if="!disabled" type="button" class="ios-chip-remove" :aria-label="`remove ${item}`" @click="remove(index)">
          ×
        </button>
      </span>
    </div>
    <div v-if="!disabled" class="ios-row" style="min-height: 44px">
      <input
        v-model="draft"
        class="ios-input ios-input--left"
        :placeholder="placeholder"
        autocapitalize="off"
        autocomplete="off"
        autocorrect="off"
        spellcheck="false"
        @keydown.enter.prevent="add"
        @keydown.backspace="onBackspace"
        @blur="add"
      >
      <button type="button" class="ios-add-btn ios-small" :disabled="!draft.trim()" @click="add">+</button>
    </div>
  </div>
</template>