<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import IosSwitch from './IosSwitch.vue'
import IosChipsInput from './IosChipsInput.vue'
import IosSegmented from './IosSegmented.vue'
import IosGroup from './IosGroup.vue'
import { showToast } from './toast'
import { iosConfirm } from './dialog'

interface ForwardPortRow {
  proto?: string
  bind_ip?: string
  bind_port?: number | string
  dst_ip?: string
  dst_port?: number | string
}

interface ForwardConfig {
  proxy_cidrs?: string[]
  port_forwards?: ForwardPortRow[]
  enable_exit_node?: boolean
  exit_nodes?: string[]
  vpn_portal_config?: { enabled?: boolean }
  [key: string]: any
}

const props = defineProps<{
  clientRunning: boolean
  instanceIds: string[]
  runningIds: string[]
  titles: Record<string, string>
  configs: Record<string, ForwardConfig | undefined>
  editableIds?: Record<string, boolean>
  savingId?: string
}>()

const emit = defineEmits<{
  (e: 'open-network', id: string): void
  (e: 'save-config', payload: { id: string, config: Record<string, any> }): void
  (e: 'open-vpnportal', id: string): void
  (e: 'go-home'): void
}>()

const { t } = useI18n()

const selectedId = ref<string>('')
const pickerOpen = ref(false)

function chooseInstance(id: string) {
  selectedId.value = id
  pickerOpen.value = false
}

watch(
  () => props.instanceIds,
  (ids) => {
    if (!ids.length) {
      selectedId.value = ''
      return
    }
    if (selectedId.value && ids.includes(selectedId.value)) return
    selectedId.value = props.runningIds.find(id => ids.includes(id)) ?? ids[0]
  },
  { immediate: true },
)

function isRunning(id: string): boolean {
  return !!id && props.runningIds.includes(id)
}

function titleOf(id: string): string {
  return props.titles[id] || id.slice(0, 8)
}

function cidrsOf(id: string): string[] {
  return (id && props.configs[id]?.proxy_cidrs) || []
}

function portsOf(id: string): ForwardPortRow[] {
  return (id && props.configs[id]?.port_forwards) || []
}

function exitNodesOf(id: string): string[] {
  return (id && props.configs[id]?.exit_nodes) || []
}

function exitEnabled(id: string): boolean {
  return !!id && props.configs[id]?.enable_exit_node === true
}

function vpnEnabled(id: string): boolean {
  const cfg = id ? props.configs[id]?.vpn_portal_config : undefined
  return !!cfg && cfg.enabled !== false
}

const configLoaded = computed(() => !!selectedId.value && props.configs[selectedId.value] !== undefined)
const selectedRunning = computed(() => selectedId.value ? isRunning(selectedId.value) : props.clientRunning)
const canEdit = computed(() => {
  if (!selectedId.value || !configLoaded.value || props.savingId) return false
  return props.editableIds?.[selectedId.value] !== false
})

const subOn = computed(() => configLoaded.value && cidrsOf(selectedId.value).length > 0)
const portOn = computed(() => configLoaded.value && portsOf(selectedId.value).length > 0)
const exitOn = computed(() => configLoaded.value && exitEnabled(selectedId.value))
const enabledCount = computed(() => (subOn.value ? 1 : 0) + (portOn.value ? 1 : 0) + (exitOn.value ? 1 : 0))

const exitListText = computed(() => exitNodesOf(selectedId.value).join(', '))

const ARC_LEN = { sub: 408.4, port: 307.9, exit: 207.3 }

function cloneConfig(cfg: ForwardConfig): ForwardConfig {
  return JSON.parse(JSON.stringify(cfg))
}

function applyPatch(patch: Partial<ForwardConfig>) {
  const id = selectedId.value
  const base = id ? props.configs[id] : undefined
  if (!id || !base || !canEdit.value) return
  const next = cloneConfig(base)
  Object.assign(next, patch)
  emit('save-config', { id, config: next })
}

// ---------------- inline editor sheet ----------------
type EditorSection = 'sub' | 'port' | 'exit'
const editorVisible = ref(false)
const editorDraft = ref<ForwardConfig>()
const editorBody = ref<HTMLElement | null>(null)
const subSection = ref<HTMLElement | null>(null)
const portSection = ref<HTMLElement | null>(null)
const exitSection = ref<HTMLElement | null>(null)

function openEditor(focus: EditorSection = 'sub') {
  const id = selectedId.value
  const base = id ? props.configs[id] : undefined
  if (!base || !canEdit.value) return
  const draft = cloneConfig(base)
  if (!Array.isArray(draft.proxy_cidrs)) draft.proxy_cidrs = []
  if (!Array.isArray(draft.port_forwards)) draft.port_forwards = []
  if (!Array.isArray(draft.exit_nodes)) draft.exit_nodes = []
  draft.enable_exit_node = draft.enable_exit_node === true
  editorDraft.value = draft
  editorVisible.value = true
  void nextTick(() => {
    const target = focus === 'port' ? portSection.value : focus === 'exit' ? exitSection.value : subSection.value
    const body = editorBody.value
    if (target && body) {
      const top = target.offsetTop - body.offsetTop - 8
      body.scrollTo({ top: Math.max(0, top), behavior: 'auto' })
    }
  })
}

function closeEditor() {
  editorVisible.value = false
  editorDraft.value = undefined
}

function saveEditor() {
  const id = selectedId.value
  const draft = editorDraft.value
  if (!id || !draft || !canEdit.value) return
  const cfg = cloneConfig(draft)
  if (!Array.isArray(cfg.proxy_cidrs)) cfg.proxy_cidrs = []
  if (!Array.isArray(cfg.port_forwards)) cfg.port_forwards = []
  if (!Array.isArray(cfg.exit_nodes)) cfg.exit_nodes = []
  emit('save-config', { id, config: cfg })
  closeEditor()
}

// ---------------- subnet / exit toggles ----------------
async function toggleSub(next: boolean) {
  if (!canEdit.value) return
  if (next) {
    openEditor('sub')
    return
  }
  const ok = await iosConfirm({
    title: t('ios.forward_disable_sub_title'),
    message: t('ios.forward_disable_sub_msg'),
    confirmText: t('ios.forward_off'),
    cancelText: t('web.common.cancel'),
    danger: true,
  })
  if (ok) applyPatch({ proxy_cidrs: [] })
}

async function togglePort(next: boolean) {
  if (!canEdit.value) return
  if (next) {
    openEditor('port')
    return
  }
  const ok = await iosConfirm({
    title: t('ios.forward_disable_port_title'),
    message: t('ios.forward_disable_port_msg'),
    confirmText: t('ios.forward_off'),
    cancelText: t('web.common.cancel'),
    danger: true,
  })
  if (ok) applyPatch({ port_forwards: [] })
}

function toggleExit(next: boolean) {
  if (!canEdit.value) return
  applyPatch({ enable_exit_node: next })
}

// ---------------- port forward sub-editor ----------------
const portEditVisible = ref(false)
const portEditIndex = ref(-1)
const portDraft = ref<ForwardPortRow>()
const pfProtoOptions = [
  { label: 'TCP', value: 'tcp' },
  { label: 'UDP', value: 'udp' },
]

function pfPort(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, '')
  const n = Number(digits || '0')
  return Math.max(1, Math.min(65535, Number.isFinite(n) ? n : 1))
}

function setPortNum(field: 'bind_port' | 'dst_port', raw: string) {
  if (portDraft.value) portDraft.value[field] = pfPort(raw)
}

function setPortProto(value: string | number) {
  if (portDraft.value) portDraft.value.proto = String(value)
}

function openPortEditor(index: number) {
  const list = editorDraft.value?.port_forwards
  if (!list) return
  portEditIndex.value = index
  if (index >= 0 && list[index]) {
    portDraft.value = JSON.parse(JSON.stringify(list[index]))
  } else {
    portDraft.value = { proto: 'tcp', bind_ip: '0.0.0.0', bind_port: 8080, dst_ip: '', dst_port: 80 }
  }
  portEditVisible.value = true
}

function closePortEditor() {
  portEditVisible.value = false
  portDraft.value = undefined
}

function commitPortEditor() {
  const draft = portDraft.value
  const list = editorDraft.value?.port_forwards
  if (!draft || !list) return
  const row: ForwardPortRow = {
    ...draft,
    proto: (draft.proto || 'tcp').toLowerCase(),
    bind_ip: (draft.bind_ip || '').trim() || '0.0.0.0',
    dst_ip: (draft.dst_ip || '').trim(),
  }
  if (!row.dst_ip) {
    showToast(t('ios.pf_dst_required'), 'warn')
    return
  }
  if (portEditIndex.value >= 0) list[portEditIndex.value] = row
  else list.push(row)
  closePortEditor()
}

function removePort(index: number) {
  const list = editorDraft.value?.port_forwards
  if (!list) return
  list.splice(index, 1)
}

function pfSummary(row: ForwardPortRow): string {
  return `${row.proto || 'tcp'}://${row.bind_ip || '0.0.0.0'}:${row.bind_port ?? ''} → ${row.dst_ip || '?'}:${row.dst_port ?? ''}`
}

function openVpnPortal() {
  if (selectedId.value) emit('open-vpnportal', selectedId.value)
}
</script>

<template>
  <div class="ios-scroll ios-scroll--tabs">
    <div class="fwd-head">
      <div class="fwd-eyebrow">
        <span class="fwd-mark">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M4 8.5 12 4l8 4.5-8 4.5-8-4.5Z" fill="#fff" />
            <path d="m4 12.6 8 4.5 8-4.5" stroke="#fff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />
            <path d="m4 16.4 8 4.4 8-4.4" stroke="#fff" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" opacity=".6" />
          </svg>
        </span>
        <span>EasyTier</span>
      </div>

      <div class="fwd-title-row">
        <h1 class="fwd-title">{{ t('ios.forward') }}</h1>
        <span class="fwd-chip" :class="{ on: selectedRunning }">
          <i />
          <span>{{ t(selectedRunning ? 'running' : 'network_stopped') }}</span>
        </span>
      </div>
    </div>

    <!-- 未运行 -->
    <div v-if="!clientRunning" class="fwd-card">
      <div class="ios-empty">
        <div class="ios-empty-icon">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h11M4 8l3-3M4 8l3 3" /><path d="M20 16H9m11 0-3-3m3 3-3 3" /></svg>
        </div>
        <div class="ios-empty-title">{{ t('ios.forward') }}</div>
        <div class="ios-empty-text ios-break">{{ t('client.not_running') }}</div>
      </div>
    </div>

    <!-- 还没有网络 -->
    <div v-else-if="instanceIds.length === 0" class="fwd-card">
      <div class="ios-empty">
        <div class="ios-empty-icon">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h11M4 8l3-3M4 8l3 3" /><path d="M20 16H9m11 0-3-3m3 3-3 3" /></svg>
        </div>
        <div class="ios-empty-text">{{ t('ios.forward_no_network') }}</div>
        <button
          type="button"
          class="ios-btn ios-btn--tinted"
          style="width: auto; min-height: 38px; padding: 0 22px; margin-top: 4px"
          @click="emit('go-home')"
        >
          {{ t('ios.forward_go') }}
        </button>
      </div>
    </div>

    <template v-else>
      <!-- 网络实例选择 -->
      <div class="fwd-picker" :class="{ open: pickerOpen }">
        <div v-if="pickerOpen" class="fwd-picker-backdrop" @click="pickerOpen = false" />
        <button
          type="button"
          class="fwd-picker-row"
          :aria-expanded="pickerOpen"
          aria-haspopup="listbox"
          @click="pickerOpen = !pickerOpen"
        >
          <span class="fwd-picker-main">
            <i class="fwd-picker-dot" :class="{ off: !selectedRunning }" />
            <span class="fwd-picker-name">{{ titleOf(selectedId) }}</span>
          </span>
          <span class="fwd-picker-meta">
            <span class="fwd-picker-state" :class="{ on: selectedRunning }">{{ t(selectedRunning ? 'running' : 'network_stopped') }}</span>
            <svg class="fwd-picker-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m7 9 5-5 5 5" />
              <path d="m7 15 5 5 5-5" />
            </svg>
          </span>
        </button>
        <div v-if="pickerOpen" class="fwd-picker-menu" role="listbox">
          <button
            v-for="id in instanceIds"
            :key="`fwd-opt-${id}`"
            type="button"
            role="option"
            class="fwd-picker-option"
            :class="{ active: id === selectedId }"
            :aria-selected="id === selectedId"
            @click="chooseInstance(id)"
          >
            <i class="fwd-picker-dot" :class="{ off: !isRunning(id) }" />
            <span class="fwd-picker-option-name">{{ titleOf(id) }}</span>
            <span class="fwd-picker-option-state">{{ t(isRunning(id) ? 'running' : 'network_stopped') }}</span>
            <svg v-if="id === selectedId" class="fwd-picker-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m5 12.5 4.5 4.5L19 7.5" />
            </svg>
          </button>
        </div>
      </div>

      <!-- 通道总览 -->
      <section class="fwd-card fwd-hero">
        <div class="fwd-hero-top">
          <span class="fwd-hero-lbl">{{ t('ios.forward_overview') }}</span>
          <span class="fwd-hero-sub">{{ t('ios.forward_enabled') }} <b>{{ enabledCount }} / 3</b></span>
        </div>
        <div class="fwd-hero-body">
          <div class="fwd-rings">
            <svg viewBox="0 0 160 160" role="img" aria-label="通道总览">
              <g transform="rotate(-90 80 80)" fill="none" stroke-width="11">
                <circle cx="80" cy="80" r="65" stroke="#007AFF" stroke-opacity=".15" />
                <circle cx="80" cy="80" r="49" stroke="#5856D6" stroke-opacity=".15" />
                <circle cx="80" cy="80" r="33" stroke="#FF9500" stroke-opacity=".15" />
                <circle
                  class="fwd-arc"
                  cx="80"
                  cy="80"
                  r="65"
                  stroke="#007AFF"
                  :stroke-dasharray="ARC_LEN.sub"
                  :stroke-dashoffset="subOn ? 0 : ARC_LEN.sub"
                  :opacity="subOn ? 1 : 0"
                />
                <circle
                  class="fwd-arc"
                  cx="80"
                  cy="80"
                  r="49"
                  stroke="#5856D6"
                  :stroke-dasharray="ARC_LEN.port"
                  :stroke-dashoffset="portOn ? 0 : ARC_LEN.port"
                  :opacity="portOn ? 1 : 0"
                />
                <circle
                  class="fwd-arc"
                  cx="80"
                  cy="80"
                  r="33"
                  stroke="#FF9500"
                  :stroke-dasharray="ARC_LEN.exit"
                  :stroke-dashoffset="exitOn ? 0 : ARC_LEN.exit"
                  :opacity="exitOn ? 1 : 0"
                />
              </g>
              <text class="fwd-ring-num" x="80" y="89" text-anchor="middle">{{ enabledCount }}/3</text>
            </svg>
          </div>
          <div class="fwd-legend">
            <div class="fwd-lg fwd-lg--sub" :class="{ on: subOn }">
              <i class="fwd-lg-dot" />
              <span class="fwd-lg-name">{{ t('ios.forward_sub_label') }}</span>
              <b>{{ t(subOn ? 'ios.forward_on' : 'ios.forward_off') }}</b>
            </div>
            <div class="fwd-lg fwd-lg--port" :class="{ on: portOn }">
              <i class="fwd-lg-dot" />
              <span class="fwd-lg-name">{{ t('ios.forward_port_label') }}</span>
              <b>{{ t(portOn ? 'ios.forward_on' : 'ios.forward_off') }}</b>
            </div>
            <div class="fwd-lg fwd-lg--exit" :class="{ on: exitOn }">
              <i class="fwd-lg-dot" />
              <span class="fwd-lg-name">{{ t('ios.forward_exit_short') }}</span>
              <b>{{ t(exitOn ? 'ios.forward_on' : 'ios.forward_off') }}</b>
            </div>
          </div>
        </div>
      </section>

      <!-- 通道明细 -->
      <section class="fwd-card fwd-list" aria-label="转发通道">
        <div class="ios-row fwd-ch" :class="{ 'fwd-ch--editable': canEdit }" @click="openEditor('sub')">
          <span class="ios-row-icon ios-row-icon--blue">
            <svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M128,24h0A104,104,0,1,0,232,128,104.12,104.12,0,0,0,128,24Zm78.36,64H170.71a135.28,135.28,0,0,0-22.3-45.6A88.29,88.29,0,0,1,206.37,88ZM216,128a87.61,87.61,0,0,1-3.33,24H174.16a157.44,157.44,0,0,0,0-48h38.51A87.61,87.61,0,0,1,216,128ZM128,43a115.27,115.27,0,0,1,26,45H102A115.11,115.11,0,0,1,128,43ZM102,168H154a115.11,115.11,0,0,1-26,45A115.27,115.27,0,0,1,102,168Zm-3.9-16a140.84,140.84,0,0,1,0-48h59.88a140.84,140.84,0,0,1,0,48Zm50.35,61.6a135.28,135.28,0,0,0,22.3-45.6h35.66A88.29,88.29,0,0,1,148.41,213.6Z" /></svg>
          </span>
          <span class="ios-row-label fwd-ch-tx">
            <b class="fwd-ch-title">{{ t('ios.forward_sub_label') }}</b>
            <small>{{ !configLoaded ? t('ios.forward_loading') : subOn ? t('ios.forward_sub_on', { n: cidrsOf(selectedId).length }) : t('ios.forward_sub_none') }}</small>
          </span>
          <span class="ios-pill" :class="subOn ? 'ios-pill--green' : 'ios-pill--gray'">{{ t(subOn ? 'ios.forward_on' : 'ios.forward_off') }}</span>
          <IosSwitch :model-value="subOn" :disabled="!canEdit" @update:model-value="toggleSub" />
        </div>

        <div class="ios-row fwd-ch" :class="{ 'fwd-ch--editable': canEdit }" @click="openEditor('port')">
          <span class="ios-row-icon ios-row-icon--indigo">
            <svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M32,80a8,8,0,0,1,8-8H77.17a28,28,0,0,1,53.66,0H216a8,8,0,0,1,0,16H130.83a28,28,0,0,1-53.66,0H40A8,8,0,0,1,32,80Zm184,88H194.83a28,28,0,0,0-53.66,0H40a8,8,0,0,0,0,16H141.17a28,28,0,0,0,53.66,0H216a8,8,0,0,0,0-16Z" /></svg>
          </span>
          <span class="ios-row-label fwd-ch-tx">
            <b class="fwd-ch-title">{{ t('ios.forward_port_label') }}</b>
            <small>{{ !configLoaded ? t('ios.forward_loading') : portOn ? t('ios.forward_port_on', { n: portsOf(selectedId).length }) : t('ios.forward_port_none') }}</small>
          </span>
          <span class="ios-pill" :class="portOn ? 'ios-pill--green' : 'ios-pill--gray'">{{ t(portOn ? 'ios.forward_on' : 'ios.forward_off') }}</span>
          <IosSwitch :model-value="portOn" :disabled="!canEdit" @update:model-value="togglePort" />
        </div>

        <div class="ios-row fwd-ch" :class="{ 'fwd-ch--editable': canEdit }" @click="openEditor('exit')">
          <span class="ios-row-icon ios-row-icon--orange">
            <svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M128,16a88.1,88.1,0,0,0-88,88c0,75.3,80,132.17,83.41,134.55a8,8,0,0,0,9.18,0C136,236.17,216,179.3,216,104A88.1,88.1,0,0,0,128,16Zm0,56a32,32,0,1,1-32,32A32,32,0,0,1,128,72Z" /></svg>
          </span>
          <span class="ios-row-label fwd-ch-tx">
            <b class="fwd-ch-title">{{ t('ios.forward_exit_label') }}</b>
            <small>{{ !configLoaded ? t('ios.forward_loading') : t('ios.forward_exit_sub', { v: exitListText || t('ios.forward_unconfigured') }) }}</small>
          </span>
          <span class="ios-pill" :class="exitOn ? 'ios-pill--green' : 'ios-pill--gray'">{{ t(exitOn ? 'ios.forward_on' : 'ios.forward_off') }}</span>
          <IosSwitch :model-value="exitOn" :disabled="!canEdit" @update:model-value="toggleExit" />
        </div>

        <button type="button" class="ios-row ios-row--button ios-row--chevron" :disabled="!canEdit" @click="openEditor('exit')">
          <span class="ios-row-label fwd-exit-row-lbl">{{ t('ios.forward_exit_list_label') }}</span>
          <span class="ios-row-value fwd-exit-value" :class="{ 'is-set': !!exitListText }">
            {{ !configLoaded ? t('ios.forward_loading') : (exitListText || t('ios.forward_unconfigured')) }}
          </span>
          <span class="ios-chevron" />
        </button>

        <button v-if="configLoaded && vpnEnabled(selectedId)" type="button" class="ios-row ios-row--button ios-row--chevron" @click="openVpnPortal">
          <span class="ios-row-icon ios-row-icon--indigo">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4.5 6v5.6c0 4.3 3 7.6 7.5 9.4 4.5-1.8 7.5-5.1 7.5-9.4V6z" /><path d="m8.8 12 2.2 2.2 4.2-4.4" /></svg>
          </span>
          <span class="ios-row-label ios-blue">{{ t('vpn_portal_devices') }}</span>
          <span class="ios-chevron" />
        </button>
      </section>

      <div class="ios-btn-wrap fwd-actions">
        <button type="button" class="ios-btn" :disabled="!canEdit" @click="openEditor('sub')">
          <svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M32,80a8,8,0,0,1,8-8H77.17a28,28,0,0,1,53.66,0H216a8,8,0,0,1,0,16H130.83a28,28,0,0,1-53.66,0H40A8,8,0,0,1,32,80Zm184,88H194.83a28,28,0,0,0-53.66,0H40a8,8,0,0,0,0,16H141.17a28,28,0,0,0,53.66,0H216a8,8,0,0,0,0-16Z" /></svg>
          <span>{{ t('ios.forward_edit') }}</span>
        </button>
      </div>
    </template>
  </div>

  <!-- 转发设置编辑弹层（本页内编辑，不跳转配置页） -->
  <div v-if="editorVisible && editorDraft" class="ios-overlay" @click.self="closeEditor">
    <div class="ios-sheet fwd-editor-sheet">
      <div class="ios-sheet-head">
        <button type="button" class="ios-sheet-btn" @click="closeEditor">{{ t('web.common.cancel') }}</button>
        <h3 class="ios-sheet-title">{{ t('ios.forward_edit') }}</h3>
        <button type="button" class="ios-sheet-btn ios-sheet-btn--right" :disabled="!canEdit" @click="saveEditor">{{ t('web.common.save') }}</button>
      </div>
      <div ref="editorBody" class="ios-sheet-body">
        <div ref="subSection">
          <IosGroup :title="t('ios.forward_sub_label')">
            <IosChipsInput
              :model-value="editorDraft.proxy_cidrs ?? []"
              placeholder="10.0.0.0/24"
              @update:model-value="editorDraft.proxy_cidrs = $event"
            />
          </IosGroup>
        </div>

        <div ref="portSection">
          <IosGroup :title="t('ios.forward_port_label')">
            <div
              v-for="(row, index) in editorDraft.port_forwards"
              :key="`pf-${index}`"
              class="ios-row ios-row--button fwd-pf-row"
              @click="openPortEditor(index)"
            >
              <span class="ios-row-label ios-mono fwd-pf-summary">{{ pfSummary(row) }}</span>
              <button type="button" class="ios-icon-btn ios-icon-btn--danger" @click.stop="removePort(index)">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 7h14M10 11v6M14 11v6M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M9 7V4.6A1.6 1.6 0 0 1 10.6 3h2.8A1.6 1.6 0 0 1 15 4.6V7" /></svg>
              </button>
            </div>
            <button type="button" class="ios-row ios-row--button ios-row--center fwd-add-row" @click="openPortEditor(-1)">
              <span class="ios-row-label ios-blue">+ {{ t('port_forwards_add_btn') }}</span>
            </button>
          </IosGroup>
        </div>

        <div ref="exitSection">
          <IosGroup :title="t('ios.forward_exit_label')">
            <div class="ios-row">
              <span class="ios-row-label">{{ t('ios.forward_exit_label') }}</span>
              <IosSwitch :model-value="editorDraft.enable_exit_node === true" @update:model-value="editorDraft.enable_exit_node = $event" />
            </div>
            <div class="ios-row ios-row--label">
              <span class="ios-row-label ios-small ios-muted">{{ t('ios.forward_exit_list_label') }}</span>
            </div>
            <IosChipsInput
              :model-value="editorDraft.exit_nodes ?? []"
              placeholder="192.168.8.8"
              @update:model-value="editorDraft.exit_nodes = $event"
            />
          </IosGroup>
        </div>
      </div>
    </div>
  </div>

  <!-- 单条端口转发编辑弹层 -->
  <div v-if="portEditVisible && portDraft" class="ios-overlay fwd-overlay-top" @click.self="closePortEditor">
    <div class="ios-sheet">
      <div class="ios-sheet-head">
        <button type="button" class="ios-sheet-btn" @click="closePortEditor">{{ t('web.common.cancel') }}</button>
        <h3 class="ios-sheet-title">{{ t('edit_port_forward') }}</h3>
        <button type="button" class="ios-sheet-btn ios-sheet-btn--right" @click="commitPortEditor">{{ t('web.common.save') }}</button>
      </div>
      <div class="ios-sheet-body">
        <IosGroup>
          <div class="ios-row" style="flex-wrap: wrap">
            <span class="ios-row-label" style="flex-basis: 100%">{{ t('acl.rule.protocol') }}</span>
            <div style="flex: 1">
              <IosSegmented :model-value="portDraft.proto || 'tcp'" :options="pfProtoOptions" @update:model-value="setPortProto" />
            </div>
          </div>
          <div class="ios-row">
            <span class="ios-row-label">{{ t('port_forwards_bind_addr') }}</span>
            <input v-model="portDraft.bind_ip" class="ios-input ios-input--mono" placeholder="0.0.0.0" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false">
          </div>
          <div class="ios-row">
            <span class="ios-row-label">Port</span>
            <input
              class="ios-input"
              inputmode="numeric"
              placeholder="65535"
              :value="portDraft.bind_port"
              @input="setPortNum('bind_port', ($event.target as HTMLInputElement).value)"
            >
          </div>
          <div class="ios-row">
            <span class="ios-row-label">{{ t('port_forwards_dst_addr') }}</span>
            <input v-model="portDraft.dst_ip" class="ios-input ios-input--mono" placeholder="10.126.126.1" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false">
          </div>
          <div class="ios-row">
            <span class="ios-row-label">Port</span>
            <input
              class="ios-input"
              inputmode="numeric"
              placeholder="65535"
              :value="portDraft.dst_port"
              @input="setPortNum('dst_port', ($event.target as HTMLInputElement).value)"
            >
          </div>
        </IosGroup>
      </div>
    </div>
  </div>
</template>

<style scoped>
.fwd-head {
  padding: 4px 16px 12px;
}

.fwd-eyebrow {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 18px;
  color: var(--ios-text-2);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.fwd-mark {
  width: 17px;
  height: 17px;
  border-radius: 5px;
  background: var(--ios-blue);
  display: grid;
  place-items: center;
  flex: none;
  box-shadow: 0 1px 3px -1px rgba(0, 122, 255, 0.5);
}

.fwd-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 2px;
}

.fwd-title {
  margin: 0;
  font-size: 1.6875rem;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.3px;
  color: var(--ios-text);
}

.fwd-chip {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--ios-text-2);
  background: var(--ios-fill);
  transition: background 0.25s, color 0.25s;
}

.fwd-chip i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ios-gray);
  flex: none;
  transition: background 0.25s, box-shadow 0.25s;
}

.fwd-chip.on {
  color: #248a3d;
  background: var(--ios-green-tint);
}

.fwd-chip.on i {
  background: var(--ios-green);
  box-shadow: 0 0 0 2.5px rgba(52, 199, 89, 0.2);
}

:global(html[data-theme="dark"]) .fwd-chip.on {
  color: #30d158;
}

.fwd-picker {
  position: relative;
  z-index: 20;
  margin: 0 16px;
}

.fwd-picker-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1;
}

.fwd-picker-row {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  min-height: 52px;
  padding: 0 14px;
  border: 0.5px solid var(--ios-card-border);
  border-radius: 16px;
  background: var(--ios-card);
  box-shadow: 0 1px 2px rgba(16, 24, 40, 0.03);
  color: var(--ios-text);
  text-align: left;
}

.fwd-picker-main {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
}

.fwd-picker-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ios-green);
  flex: none;
}

.fwd-picker-dot.off {
  background: var(--ios-gray);
}

.fwd-picker-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.9375rem;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.fwd-picker-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}

.fwd-picker-state {
  font-size: 0.75rem;
  color: var(--ios-text-2);
  white-space: nowrap;
}

.fwd-picker-state.on {
  color: #248a3d;
}

:global(html[data-theme="dark"]) .fwd-picker-state.on {
  color: #30d158;
}

.fwd-picker-arrow {
  width: 16px;
  height: 16px;
  color: var(--ios-blue);
  flex: none;
  transition: transform 0.18s ease;
}

.fwd-picker.open .fwd-picker-arrow {
  transform: rotate(180deg);
}

.fwd-picker-menu {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  right: 0;
  z-index: 3;
  padding: 4px 0;
  border: 0.5px solid var(--ios-card-border);
  border-radius: 14px;
  background: var(--ios-card);
  box-shadow: 0 8px 24px rgba(16, 24, 40, 0.14);
  overflow: hidden;
}

.fwd-picker-option {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  padding: 8px 14px;
  border: 0;
  background: transparent;
  color: var(--ios-text);
  text-align: left;
}

.fwd-picker-option + .fwd-picker-option {
  border-top: 0.5px solid var(--ios-sep);
}

.fwd-picker-option.active {
  font-weight: 600;
}

.fwd-picker-option-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.9375rem;
}

.fwd-picker-option-state {
  flex: none;
  font-size: 0.75rem;
  font-weight: 400;
  color: var(--ios-text-2);
  white-space: nowrap;
}

.fwd-picker-check {
  width: 16px;
  height: 16px;
  color: var(--ios-blue);
  flex: none;
}

.fwd-card {
  margin: 12px 16px 0;
  background: var(--ios-card);
  border: 0.5px solid var(--ios-card-border);
  border-radius: 14px;
  box-shadow: 0 1px 2px rgba(16, 24, 40, 0.03);
  overflow: hidden;
}

.fwd-hero {
  padding: 12px 14px;
}

.fwd-hero-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.fwd-hero-lbl {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.875rem;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--ios-text);
}

.fwd-hero-sub {
  flex: none;
  white-space: nowrap;
  font-size: 0.75rem;
  color: var(--ios-text-2);
}

.fwd-hero-sub b {
  color: var(--ios-text);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.fwd-hero-body {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
}

.fwd-rings {
  width: 118px;
  height: 118px;
  flex: none;
}

.fwd-rings svg {
  width: 100%;
  height: 100%;
  display: block;
}

.fwd-arc {
  fill: none;
  stroke-linecap: round;
  transition: stroke-dashoffset 0.55s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.3s ease;
}

.fwd-ring-num {
  fill: var(--ios-text);
  font-size: 29px;
  font-weight: 700;
  letter-spacing: -0.01em;
  font-variant-numeric: tabular-nums;
}

.fwd-legend {
  flex: 1;
  min-width: 0;
  padding-left: 2px;
}

.fwd-lg {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto;
  align-items: center;
  gap: 0 8px;
  padding: 9px 0;
}

.fwd-lg + .fwd-lg {
  border-top: 0.5px solid var(--ios-sep);
}

.fwd-lg-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.fwd-lg--sub .fwd-lg-dot {
  background: var(--ios-blue);
}

.fwd-lg--port .fwd-lg-dot {
  background: var(--ios-indigo);
}

.fwd-lg--exit .fwd-lg-dot {
  background: var(--ios-orange);
}

.fwd-lg-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 0.9375rem;
  font-weight: 500;
  color: var(--ios-text);
  letter-spacing: 0.01em;
  white-space: nowrap;
}

.fwd-lg b {
  flex: none;
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--ios-text-3);
  white-space: nowrap;
  transition: color 0.25s;
}

.fwd-lg.on b {
  font-weight: 600;
}

.fwd-lg.on.fwd-lg--sub b {
  color: var(--ios-blue);
}

.fwd-lg.on.fwd-lg--port b {
  color: var(--ios-indigo);
}

.fwd-lg.on.fwd-lg--exit b {
  color: #c77700;
}

:global(html[data-theme="dark"]) .fwd-lg.on.fwd-lg--exit b {
  color: #ff9f0a;
}

.fwd-ch--editable {
  cursor: pointer;
}

.fwd-ch-tx {
  display: flex;
  flex-direction: column;
  min-width: 0;
  text-align: left;
}

.fwd-ch-title {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.9375rem;
  font-weight: 500;
  line-height: 1.32;
  letter-spacing: 0.01em;
}

.fwd-ch-tx small {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.7188rem;
  line-height: 1.4;
  color: var(--ios-text-2);
  font-weight: 400;
}

.fwd-exit-row-lbl {
  text-align: left;
}

.fwd-exit-value {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fwd-exit-value.is-set {
  color: var(--ios-text);
  font-weight: 500;
}

.fwd-actions {
  margin-top: 12px;
}

.fwd-card .ios-empty {
  padding: 28px 20px;
}

.fwd-editor-sheet {
  height: auto;
  max-height: 86%;
}

.fwd-editor-sheet .ios-sheet-body {
  flex: 0 1 auto;
  min-height: 0;
  padding-bottom: 20px;
}

.fwd-pf-row {
  padding-right: 6px;
}

.fwd-pf-summary {
  display: block;
  min-width: 0;
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.35;
  font-size: 0.75rem;
  text-align: left;
}

.fwd-add-row {
  min-height: 42px;
}

.fwd-overlay-top {
  z-index: 60;
}

@media (max-width: 380px) {
  .fwd-rings {
    width: 102px;
    height: 102px;
  }

  .fwd-hero {
    padding: 12px;
  }

  .fwd-lg {
    gap: 0 6px;
    padding: 8px 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .fwd-arc,
  .fwd-chip,
  .fwd-chip i,
  .fwd-picker-arrow,
  .fwd-lg b {
    transition: none !important;
  }
}
</style>