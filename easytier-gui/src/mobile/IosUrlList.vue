<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import IosGroup from './IosGroup.vue'
import { registerBackHandler } from './back'

interface ParsedUrl {
  proto: string
  host: string
  port: string
}

const props = defineProps<{
  modelValue: string[]
  protos: Record<string, number>
  defaultUrl?: string
  addLabel?: string
  sheetTitle?: string
  placeholder?: string
  disabled?: boolean
}>()
const emit = defineEmits<{
  (e: 'update:modelValue', value: string[]): void
}>()

const { t } = useI18n()

const protoNames = computed(() => Object.keys(props.protos))

const defaultParsed = computed<ParsedUrl>(() => parseUrl(props.defaultUrl ?? 'tcp://:11010'))

function parseUrl(url: string, fallbackProto?: string): ParsedUrl {
  const raw = (url ?? '').trim()
  const m = /^([a-zA-Z0-9+.-]+):\/\/(.*)$/.exec(raw)
  if (!m) {
    const proto = fallbackProto ?? protoNames.value[0] ?? 'tcp'
    if (!raw) return { proto, host: '', port: '' }
    const pm = /^(.*):(\d{1,5})$/.exec(raw)
    if (pm) return { proto, host: pm[1], port: pm[2] }
    return { proto, host: raw, port: '' }
  }
  const proto = m[1]
  let rest = m[2]
  let port = ''
  const pm = /^(.*):(\d{1,5})$/.exec(rest)
  if (pm) {
    rest = pm[1]
    port = pm[2]
  }
  return { proto, host: rest, port }
}

function buildUrl(parts: ParsedUrl): string {
  const host = parts.host.trim()
  const port = parts.port.trim()
  return `${parts.proto}://${host}${port ? `:${port}` : ''}`
}

const sheetVisible = ref(false)
const editIndex = ref(-1)
const draft = reactive<ParsedUrl>({ proto: 'tcp', host: '', port: '' })

function openNew() {
  if (props.disabled) return
  const parsed = defaultParsed.value
  editIndex.value = -1
  Object.assign(draft, {
    proto: parsed.proto,
    host: parsed.host,
    port: parsed.port,
  })
  sheetVisible.value = true
}

function openRow(index: number) {
  if (props.disabled) return
  const parsed = parseUrl((props.modelValue ?? [])[index] ?? '', defaultParsed.value.proto)
  editIndex.value = index
  Object.assign(draft, parsed)
  sheetVisible.value = true
}

function closeSheet() {
  sheetVisible.value = false
}

function saveRow() {
  if (props.disabled) return
  const next = [...(props.modelValue ?? [])]
  const url = buildUrl(draft)
  if (editIndex.value >= 0) next[editIndex.value] = url
  else next.push(url)
  emit('update:modelValue', next)
  sheetVisible.value = false
}

function removeRow(index: number) {
  if (props.disabled) return
  const next = [...(props.modelValue ?? [])]
  next.splice(index, 1)
  emit('update:modelValue', next)
}

function onPortInput(raw: string) {
  draft.port = raw.replace(/[^0-9]/g, '').slice(0, 5)
}

let unregisterBack: (() => void) | undefined
onMounted(() => {
  unregisterBack = registerBackHandler(() => {
    if (sheetVisible.value) {
      sheetVisible.value = false
      return true
    }
    return false
  })
})
onUnmounted(() => {
  unregisterBack?.()
  unregisterBack = undefined
})
</script>

<template>
  <div class="ios-stack">
    <div
      v-for="(url, index) in (modelValue ?? [])"
      :key="index"
      class="ios-row ios-row--button"
      @click="openRow(index)"
    >
      <span class="ios-row-label ios-mono ios-url-text" style="font-size: 0.75rem">{{ url }}</span>
      <button v-if="!disabled" type="button" class="ios-icon-btn ios-icon-btn--danger" @click.stop="removeRow(index)">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 7h14M10 11v6M14 11v6M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M9 7V4.6A1.6 1.6 0 0 1 10.6 3h2.8A1.6 1.6 0 0 1 15 4.6V7"/></svg>
      </button>
    </div>
    <div v-if="!disabled" class="ios-row ios-row--button ios-row--center" style="min-height: 42px" @click="openNew">
      <span class="ios-row-label">+ {{ addLabel }}</span>
    </div>
  </div>

  <div v-if="sheetVisible" class="ios-overlay" @click.self="closeSheet">
    <div class="ios-sheet">
      <div class="ios-sheet-head">
        <button type="button" class="ios-sheet-btn" @click="closeSheet">{{ t('web.common.cancel') }}</button>
        <h3 class="ios-sheet-title">{{ sheetTitle || addLabel }}</h3>
        <button type="button" class="ios-sheet-btn ios-sheet-btn--right" @click="saveRow">{{ t('web.common.save') }}</button>
      </div>
      <div class="ios-sheet-body">
        <IosGroup>
          <div class="ios-row" style="flex-wrap: wrap">
            <span class="ios-row-label" style="flex-basis: 100%">{{ t('acl.rule.protocol') }}</span>
            <div class="ios-proto-chips">
              <button
                v-for="p in protoNames"
                :key="p"
                type="button"
                class="ios-proto-chip"
                :class="{ active: draft.proto === p }"
                @click="draft.proto = p"
              >
                {{ p }}
              </button>
            </div>
          </div>
          <div class="ios-row">
            <span class="ios-row-label">Host</span>
            <input
              v-model="draft.host"
              class="ios-input ios-input--mono"
              :placeholder="placeholder || '0.0.0.0'"
              autocapitalize="off"
              autocomplete="off"
              autocorrect="off"
              spellcheck="false"
            >
          </div>
          <div class="ios-row">
            <span class="ios-row-label">Port</span>
            <input
              class="ios-input"
              inputmode="numeric"
              placeholder="11010"
              :value="draft.port"
              @input="onPortInput(($event.target as HTMLInputElement).value)"
            >
          </div>
        </IosGroup>
      </div>
    </div>
  </div>
</template>