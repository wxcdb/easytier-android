<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Api, NetworkTypes, VpnPortal } from 'easytier-frontend-lib/core'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import IosGroup from './IosGroup.vue'
import IosSwitch from './IosSwitch.vue'
import IosSegmented from './IosSegmented.vue'
import IosChipsInput from './IosChipsInput.vue'
import IosUrlList from './IosUrlList.vue'
import IosAclEditor from './IosAclEditor.vue'
import { showToast } from './toast'
import { iosConfirm } from './dialog'
import { registerBackHandler } from './back'

type NetworkConfig = NetworkTypes.NetworkConfig
type PortForwardConfig = NetworkTypes.PortForwardConfig

const props = defineProps<{
  api: Api.RemoteClient
  instanceId: string
  isNew?: boolean
  /** Whether the network instance is currently in the disabled (not running) state. */
  isDisabled: boolean
  /** Whether the network instance is currently running. */
  isRunning?: boolean
  /** Read-only permissions (no save / edit allowed). */
  readonly?: boolean
  meta?: Api.NetworkMeta
  hostname?: string
}>()

const emit = defineEmits<{
  (e: 'back'): void
  (e: 'saved', payload: { id: string, ran: boolean }): void
  (e: 'deleted', id: string): void
}>()

const { t } = useI18n()

const loading = ref(true)
const loadError = ref('')
const busy = ref(false)
const config = ref<NetworkConfig>()
const identityMode = ref<'secret' | 'credential'>('secret')
const secretVisible = ref(false)
const view = ref<'main' | 'advanced' | 'acl'>('main')
const fileInput = ref<HTMLInputElement | null>(null)

const PROTOS = NetworkTypes.PEER_PROTOCOLS
const listenerExcludedProtos = new Set(['http', 'https', 'txt', 'srv'])
const listenerProtos = Object.fromEntries(
  Object.entries(PROTOS).filter(([proto]) => !listenerExcludedProtos.has(proto)),
)

interface BoolFlag { field: keyof NetworkConfig; help: string }
const boolFlags: BoolFlag[] = [
  ...NetworkTypes.formFlags(),
  { field: 'ipv6_public_addr_auto', help: 'ipv6_public_addr_auto_help' },
]

const credentialInvalid = computed(
  () => identityMode.value === 'credential' && !(config.value?.credential_secret ?? '').trim(),
)

const canDelete = computed(() => {
  if (props.isNew) return false
  return Api.ConfigFilePermission.isDeletable(props.meta?.config_permission ?? 0)
})

const editable = computed(() => Api.ConfigFilePermission.isEditable(props.meta?.config_permission ?? 0))

const hostnamePlaceholder = computed(() => t('hostname_placeholder', [props.hostname || '']))

function flagChecked(field: keyof NetworkConfig): boolean {
  const value = config.value?.[field]
  return typeof value === 'boolean' ? value : NetworkTypes.defaultFlagValue(field)
}

function setFlag(field: keyof NetworkConfig, value: boolean) {
  if (!config.value || props.readonly) return
  Object.assign(config.value, { [field]: value })
}

function normalizePortForwards(network: NetworkConfig) {
  for (const pf of network.port_forwards ?? []) {
    pf.proto = (pf.proto || 'tcp').toLowerCase()
    pf.bind_ip = (pf.bind_ip || '').trim() || '0.0.0.0'
    pf.dst_ip = (pf.dst_ip || '').trim()
  }
}

function syncNormalized(network: NetworkConfig) {
  Object.assign(network, NetworkTypes.normalizeNetworkConfig(network))
  normalizePortForwards(network)
  if (network.vpn_portal_config?.enabled !== false && network.vpn_portal_config
    && !network.vpn_portal_config.wireguard_private_key) {
    network.vpn_portal_config.wireguard_private_key = VpnPortal.createVpnPortalConfig().wireguard_private_key
  }
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    if (props.isNew) {
      const cfg = NetworkTypes.DEFAULT_NETWORK_CONFIG()
      cfg.instance_id = props.instanceId
      syncNormalized(cfg)
      config.value = cfg
      identityMode.value = cfg.credential_secret ? 'credential' : 'secret'
      return
    }
    const cfg = await props.api.get_network_config(props.instanceId)
    syncNormalized(cfg)
    config.value = cfg
    identityMode.value = cfg.credential_secret ? 'credential' : 'secret'
  } catch (e) {
    loadError.value = String(e)
  } finally {
    loading.value = false
  }
}

onMounted(load)

const secureModeEnabled = computed({
  get: () => config.value?.secure_mode?.enabled === true,
  set: (value: boolean) => {
    if (!config.value || props.readonly) return
    config.value.secure_mode = value ? { enabled: true } : undefined
  },
})

const vpnPortalEnabled = computed({
  get: () => config.value?.vpn_portal_config !== undefined && config.value.vpn_portal_config.enabled !== false,
  set: (enabled: boolean) => {
    const cfg = config.value
    if (!cfg || props.readonly) return
    if (enabled && !cfg.vpn_portal_config) {
      cfg.vpn_portal_config = VpnPortal.createVpnPortalConfig()
    } else if (cfg.vpn_portal_config) {
      if (enabled && !cfg.vpn_portal_config.wireguard_private_key) {
        cfg.vpn_portal_config.wireguard_private_key = VpnPortal.createVpnPortalConfig().wireguard_private_key
      }
      cfg.vpn_portal_config.enabled = enabled
    }
  },
})

function useCredentialMode() {
  identityMode.value = 'credential'
}

function useSecretMode() {
  if (config.value) config.value.credential_secret = undefined
  identityMode.value = 'secret'
}

function parseRecvLimit(value: string): number | string | null | undefined {
  const trimmed = value.trim()
  if (trimmed.length === 0) return null
  if (!/^\d+$/.test(trimmed)) return undefined
  const limit = BigInt(trimmed)
  if (limit === 0n) return null
  if (limit > (1n << 64n) - 1n) return undefined
  return limit <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(limit) : limit.toString()
}

const recvLimitInput = computed<string>({
  get: () => config.value?.instance_recv_bps_limit == null ? '' : String(config.value.instance_recv_bps_limit),
  set: (value: string) => {
    if (!config.value || props.readonly) return
    const parsed = parseRecvLimit(value)
    if (parsed !== undefined) config.value.instance_recv_bps_limit = parsed
  },
})

function onMtuInput(raw: string) {
  if (!config.value || props.readonly) return
  const digits = raw.replace(/[^0-9]/g, '')
  if (!digits) {
    config.value.mtu = null
    return
  }
  const n = Number(digits)
  if (Number.isFinite(n)) config.value.mtu = Math.min(1380, n)
}

function onNetworkLengthInput(raw: string) {
  if (!config.value || props.readonly) return
  const digits = raw.replace(/[^0-9]/g, '')
  if (!digits) return
  const n = Number(digits)
  if (Number.isFinite(n)) config.value.network_length = Math.max(1, Math.min(32, n))
}

function onSocksPortInput(raw: string) {
  if (!config.value || props.readonly) return
  const digits = raw.replace(/[^0-9]/g, '')
  if (!digits) return
  const n = Number(digits)
  if (Number.isFinite(n)) config.value.socks5_port = Math.max(0, Math.min(65535, n))
}

// ---- port forwards ----
const pfVisible = ref(false)
const pfIndex = ref(-1)
const pfDraft = ref<PortForwardConfig>()
const pfProtoOptions = [
  { label: 'TCP', value: 'tcp' },
  { label: 'UDP', value: 'udp' },
]

function openPf(index: number) {
  if (!config.value) return
  pfIndex.value = index
  pfDraft.value = JSON.parse(JSON.stringify(config.value.port_forwards[index]))
  pfVisible.value = true
}

function addPf() {
  if (!config.value || props.readonly) return
  NetworkTypes.addRow(config.value.port_forwards)
  openPf(config.value.port_forwards.length - 1)
}

function savePf() {
  if (!config.value || !pfDraft.value) return
  const draft = pfDraft.value
  draft.proto = (draft.proto || 'tcp').toLowerCase()
  draft.bind_ip = (draft.bind_ip || '').trim() || '0.0.0.0'
  draft.dst_ip = (draft.dst_ip || '').trim()
  if (!draft.dst_ip) {
    showToast(t('ios.pf_dst_required'), 'warn')
    return
  }
  config.value.port_forwards[pfIndex.value] = draft
  pfVisible.value = false
}

function removePf(index: number) {
  if (!config.value || props.readonly) return
  NetworkTypes.removeRow(index, config.value.port_forwards)
}

function pfPort(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, '')
  const n = Number(digits || '0')
  return Math.max(1, Math.min(65535, Number.isFinite(n) ? n : 1))
}

function aclEnable() {
  if (!config.value || props.readonly) return
  config.value.acl = { acl_v1: { chains: [], group: { declares: [], members: [] } } }
}

// ---- TOML file sheet ----
const tomlVisible = ref(false)
const tomlText = ref('')
const tomlBusy = ref(false)
const tomlError = ref('')

async function openToml() {
  if (!config.value) return
  tomlVisible.value = true
  tomlBusy.value = true
  tomlError.value = ''
  tomlText.value = ''
  try {
    const { toml_config, error } = await props.api.generate_config(config.value)
    if (error) throw new Error(error)
    tomlText.value = toml_config ?? ''
  } catch (e) {
    tomlError.value = String(e)
  } finally {
    tomlBusy.value = false
  }
}

async function applyToml(text: string): Promise<boolean> {
  const resp = await props.api.parse_config(text)
  if (resp.error) {
    tomlError.value = resp.error
    return false
  }
  if (!resp.config) {
    tomlError.value = 'empty config'
    return false
  }
  const next = resp.config
  next.instance_id = config.value?.instance_id ?? props.instanceId
  syncNormalized(next)
  config.value = next
  identityMode.value = next.credential_secret ? 'credential' : 'secret'
  return true
}

async function saveToml() {
  if (props.readonly) {
    showToast(t('web.common.error'), 'warn')
    return
  }
  tomlBusy.value = true
  tomlError.value = ''
  try {
    if (await applyToml(tomlText.value)) {
      tomlVisible.value = false
      showToast(t('web.common.success'), 'success')
    }
  } catch (e) {
    tomlError.value = String(e)
  } finally {
    tomlBusy.value = false
  }
}

async function copyToml() {
  try {
    await writeText(tomlText.value)
    showToast(t('config_copied'), 'success')
  } catch (e) {
    tomlError.value = String(e)
  }
}

function triggerImport() {
  if (props.readonly) return
  fileInput.value?.click()
}

async function onImportFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const text = await file.text()
    tomlError.value = ''
    if (await applyToml(text)) {
      showToast(t('web.common.success'), 'success')
    } else if (tomlError.value) {
      showToast(tomlError.value, 'error')
    }
  } catch (e) {
    showToast(String(e), 'error')
  }
}

// ---- save / delete ----
function errText(e: unknown): string {
  if (e && typeof e === 'object') {
    const anyErr = e as { message?: string, response?: { data?: unknown } }
    if (anyErr.response?.data) return typeof anyErr.response.data === 'string' ? anyErr.response.data : JSON.stringify(anyErr.response.data)
    if (anyErr.message) return anyErr.message
  }
  return String(e)
}

async function saveAndRun() {
  const cfg = config.value
  if (!cfg || busy.value || credentialInvalid.value || props.readonly) return
  busy.value = true
  try {
    normalizePortForwards(cfg)
    const remoteSave = Api.ConfigFilePermission.isRemoveSaveable(props.meta?.config_permission ?? 0)
    await props.api.run_network(cfg, remoteSave)
    showToast(t('ios.saved_applied'), 'success')
    emit('saved', { id: cfg.instance_id, ran: true })
  } catch (e) {
    showToast(errText(e), 'error', 5000)
  } finally {
    busy.value = false
  }
}

async function saveOnly() {
  const cfg = config.value
  if (!cfg || busy.value || credentialInvalid.value || props.readonly) return
  busy.value = true
  try {
    normalizePortForwards(cfg)
    if (props.isRunning) {
      const remoteSave = Api.ConfigFilePermission.isRemoveSaveable(props.meta?.config_permission ?? 0)
      await props.api.run_network(cfg, remoteSave)
      showToast(t('ios.saved_applied'), 'success')
      emit('saved', { id: cfg.instance_id, ran: true })
    } else {
      await props.api.save_config(cfg)
      emit('saved', { id: cfg.instance_id, ran: false })
      showToast(t('web.device_management.config_saved'), 'success')
    }
  } catch (e) {
    showToast(errText(e), 'error', 5000)
  } finally {
    busy.value = false
  }
}

async function deleteNetwork() {
  if (!config.value || busy.value || props.readonly) return
  const ok = await iosConfirm({
    title: t('web.device_management.delete_network'),
    message: config.value.network_name || props.instanceId,
    confirmText: t('web.common.delete'),
    cancelText: t('web.common.cancel'),
    danger: true,
  })
  if (!ok) return
  busy.value = true
  try {
    await props.api.delete_network(props.instanceId)
    emit('deleted', props.instanceId)
  } catch (e) {
    showToast(errText(e), 'error', 5000)
  } finally {
    busy.value = false
  }
}

const pageTitle = computed(() => config.value?.network_name?.trim() || t('web.device_management.network_configuration'))

function openAdvanced() {
  view.value = 'advanced'
}

function openAcl() {
  view.value = 'acl'
}

function goBack() {
  if (view.value === 'acl') {
    view.value = 'advanced'
    return
  }
  if (view.value === 'advanced') {
    view.value = 'main'
    return
  }
  emit('back')
}

const viewTitle = computed(() => {
  if (view.value === 'advanced') return t('advanced_settings')
  if (view.value === 'acl') return t('acl.title')
  return pageTitle.value
})

const backLabel = computed(() => {
  if (view.value === 'acl') return t('advanced_settings')
  if (view.value === 'advanced') return t('basic_settings')
  return t('web.device_management.network')
})

let unregisterBack: (() => void) | undefined
onMounted(() => {
  unregisterBack = registerBackHandler(() => {
    if (tomlVisible.value) {
      tomlVisible.value = false
      return true
    }
    if (pfVisible.value) {
      pfVisible.value = false
      return true
    }
    if (view.value !== 'main') {
      goBack()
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
  <div class="ios-nav">
    <button type="button" class="ios-nav-back" @click="goBack">
      <svg viewBox="0 0 12 20" width="10" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2 L2 10 L10 18" /></svg>
      <span>{{ backLabel }}</span>
    </button>
    <div class="ios-nav-title">{{ viewTitle }}</div>
    <button
      v-if="view === 'main' && config && !props.readonly && editable && !props.isNew"
      type="button"
      class="ios-nav-action"
      @click="openToml"
    >
      {{ t('web.device_management.edit_as_file') }}
    </button>
  </div>

  <div class="ios-scroll">
    <div v-if="loading" class="ios-empty">
      <div class="ios-spinner ios-spinner--blue" />
    </div>
    <div v-else-if="loadError" class="ios-empty">
      <div class="ios-empty-title">{{ t('web.common.error') }}</div>
      <div class="ios-empty-text ios-break">{{ loadError }}</div>
      <button type="button" class="ios-btn ios-btn--tinted" style="width: auto; padding: 0 20px; min-height: 36px" @click="load">{{ t('client.retry') }}</button>
    </div>

    <template v-else-if="config">
      <!-- ================= MAIN ================= -->
      <template v-if="view === 'main'">
        <IosGroup :title="t('basic_settings')">
          <div class="ios-row">
            <span class="ios-row-label">{{ t('virtual_ipv4') }}</span>
            <input
              v-model="config.virtual_ipv4"
              class="ios-input ios-input--mono"
              :disabled="config.dhcp || props.readonly"
              placeholder="10.126.126.1"
              autocapitalize="off"
              autocomplete="off"
              autocorrect="off"
              spellcheck="false"
            >
            <span class="ios-faint">/</span>
            <input
              class="ios-input ios-input--mono"
              style="flex: none; width: 32px; text-align: center"
              inputmode="numeric"
              :disabled="config.dhcp || props.readonly"
              :value="config.network_length ?? 24"
              @input="onNetworkLengthInput(($event.target as HTMLInputElement).value)"
            >
          </div>
          <div class="ios-row">
            <span class="ios-row-label">{{ t('virtual_ipv4_dhcp') }}</span>
            <IosSwitch v-model="config.dhcp" :disabled="!!props.readonly" />
          </div>
          <div class="ios-row">
            <span class="ios-row-label">{{ t('network_name') }}</span>
            <input
              v-model="config.network_name"
              class="ios-input"
              :disabled="!!props.readonly"
              autocapitalize="off"
              autocomplete="off"
              autocorrect="off"
              spellcheck="false"
            >
          </div>

          <template v-if="identityMode === 'secret'">
            <div class="ios-row">
              <span class="ios-row-label">{{ t('network_secret') }}</span>
              <input
                v-model="config.network_secret"
                class="ios-input ios-input--mono"
                :type="secretVisible ? 'text' : 'password'"
                :disabled="!!props.readonly"
                autocapitalize="off"
                autocomplete="off"
                autocorrect="off"
                spellcheck="false"
              >
              <button v-if="!props.readonly" type="button" class="ios-password-toggle" @click="secretVisible = !secretVisible">
                {{ secretVisible ? t('web.common.disable') : t('web.common.enable') }}
              </button>
            </div>
            <div class="ios-row">
              <span class="ios-row-label">{{ t('secure_mode') }}</span>
              <IosSwitch v-model="secureModeEnabled" :disabled="!!props.readonly" />
            </div>
            <div v-if="!props.readonly" class="ios-row ios-row--button ios-row--center" @click="useCredentialMode">
              <span class="ios-row-label">{{ t('use_credential') }}</span>
            </div>
          </template>
          <template v-else>
            <div class="ios-row">
              <span class="ios-row-label">{{ t('credential_secret') }}</span>
              <input
                v-model="config.credential_secret"
                class="ios-input ios-input--mono"
                :type="secretVisible ? 'text' : 'password'"
                :disabled="!!props.readonly"
                autocapitalize="off"
                autocomplete="off"
                autocorrect="off"
                spellcheck="false"
              >
              <button v-if="!props.readonly" type="button" class="ios-password-toggle" @click="secretVisible = !secretVisible">
                {{ secretVisible ? t('web.common.disable') : t('web.common.enable') }}
              </button>
            </div>
            <div v-if="credentialInvalid" class="ios-row" style="padding-top: 0">
              <span class="ios-small ios-red">{{ t('credential_secret_hint') }}</span>
            </div>
            <div v-if="!props.readonly" class="ios-row ios-row--button ios-row--center" @click="useSecretMode">
              <span class="ios-row-label">{{ t('use_network_secret') }}</span>
            </div>
          </template>
        </IosGroup>

        <!-- actions -->
        <div v-if="!props.readonly" style="margin-bottom: 16px">
          <div class="ios-btn-wrap">
            <button type="button" class="ios-btn" :disabled="busy || credentialInvalid" @click="saveAndRun">
              <span v-if="busy" class="ios-spinner" />
              <svg v-else viewBox="0 0 24 24" width="17" height="17" fill="currentColor"><path d="M8 5.6v12.8a.8.8 0 0 0 1.22.68l10.4-6.4a.8.8 0 0 0 0-1.36L9.22 4.92A.8.8 0 0 0 8 5.6z" /></svg>
              {{ t('run_network') }}
            </button>
          </div>
          <div class="ios-btn-wrap ios-mt-8">
            <button type="button" class="ios-btn ios-btn--tinted" :disabled="busy || credentialInvalid" @click="saveOnly">
              {{ t('web.common.save') }}
            </button>
          </div>
        </div>

        <!-- 初始节点 -->
        <IosGroup :title="t('initial_nodes')">
          <IosUrlList
            v-model="config.peer_urls"
            :protos="PROTOS"
            default-url="tcp://:11010"
            :placeholder="t('initial_node_placeholder')"
            :add-label="t('add_initial_node')"
            :sheet-title="t('initial_nodes')"
            :disabled="!!props.readonly"
          />
        </IosGroup>

        <!-- 端口转发 -->
        <IosGroup :title="t('port_forwards')">
          <div
            v-for="(row, index) in config.port_forwards"
            :key="index"
            class="ios-row ios-row--button"
            @click="openPf(index)"
          >
            <span class="ios-row-label ios-mono" style="font-size: 0.75rem">
              {{ row.proto }}://{{ row.bind_ip || '0.0.0.0' }}:{{ row.bind_port }} → {{ row.dst_ip || '?' }}:{{ row.dst_port }}
            </span>
            <button v-if="!props.readonly" type="button" class="ios-icon-btn ios-icon-btn--danger" @click.stop="removePf(index)">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 7h14M10 11v6M14 11v6M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M9 7V4.6A1.6 1.6 0 0 1 10.6 3h2.8A1.6 1.6 0 0 1 15 4.6V7"/></svg>
            </button>
          </div>
          <div v-if="!props.readonly" class="ios-row ios-row--button ios-row--center" style="min-height: 42px" @click="addPf">
            <span class="ios-row-label">+ {{ t('port_forwards_add_btn') }}</span>
          </div>
        </IosGroup>

        <!-- secondary pages -->
        <IosGroup>
          <button type="button" class="ios-row ios-row--button" @click="openAdvanced">
            <span class="ios-row-icon ios-row-icon--indigo">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h10M18 7h2M4 12h2M10 12h10M4 17h7M15 17h5" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="12" r="2" /><circle cx="13" cy="17" r="2" /></svg>
            </span>
            <span class="ios-row-label">{{ t('advanced_settings') }}</span>
            <span class="ios-chevron" />
          </button>
          <button type="button" class="ios-row ios-row--button" @click="openAcl">
            <span class="ios-row-icon ios-row-icon--teal">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4.5 6v5.6c0 4.3 3 7.6 7.5 9.4 4.5-1.8 7.5-5.1 7.5-9.4V6z" /><path d="m8.8 12 2.2 2.2 4.2-4.4" /></svg>
            </span>
            <span class="ios-row-label">{{ t('acl.title') }}</span>
            <span v-if="config.acl" class="ios-row-value">{{ config.acl.acl_v1?.chains?.length ?? 0 }}</span>
            <span class="ios-chevron" />
          </button>
        </IosGroup>

        <!-- danger -->
        <IosGroup v-if="canDelete && !props.readonly">
          <div class="ios-row ios-row--button ios-row--center ios-row--danger" @click="deleteNetwork">
            <span class="ios-row-label">{{ t('web.device_management.delete_network') }}</span>
          </div>
        </IosGroup>
      </template>

      <!-- ================= ADVANCED ================= -->
      <template v-else-if="view === 'advanced'">
        <IosGroup :title="t('flags_switch')">
          <div v-for="flag in boolFlags" :key="String(flag.field)" class="ios-row">
            <span class="ios-row-label">{{ t(String(flag.field)) }}</span>
            <IosSwitch
              :model-value="flagChecked(flag.field)"
              :disabled="!!props.readonly"
              @update:model-value="setFlag(flag.field, $event)"
            />
          </div>
        </IosGroup>

        <IosGroup :title="t('ios.host_wireguard')">
          <div class="ios-row">
            <span class="ios-row-label">{{ t('hostname') }}</span>
            <input
              v-model="config.hostname"
              class="ios-input"
              :disabled="!!props.readonly"
              :placeholder="hostnamePlaceholder"
              autocapitalize="off"
              autocomplete="off"
              autocorrect="off"
              spellcheck="false"
            >
          </div>
          <div class="ios-row ios-row--label">
            <span class="ios-row-label ios-small ios-muted">{{ t('proxy_cidrs') }}</span>
          </div>
          <IosChipsInput
            :model-value="config.proxy_cidrs ?? []"
            placeholder="10.0.0.0/24"
            :disabled="!!props.readonly"
            @update:model-value="config.proxy_cidrs = $event"
          />
          <div class="ios-row">
            <span class="ios-row-label">{{ t('vpn_portal_enable') }}</span>
            <IosSwitch v-model="vpnPortalEnabled" :disabled="!!props.readonly" />
          </div>
          <template v-if="vpnPortalEnabled && config.vpn_portal_config">
            <div class="ios-row">
              <span class="ios-row-label">{{ t('vpn_portal_wireguard_listen') }}</span>
              <input
                v-model="config.vpn_portal_config.wireguard_listen"
                class="ios-input ios-input--mono"
                :disabled="!!props.readonly"
                :placeholder="t('vpn_portal_wireguard_listen_placeholder')"
                autocapitalize="off"
                autocomplete="off"
                autocorrect="off"
                spellcheck="false"
              >
            </div>
          </template>
        </IosGroup>

        <IosGroup :title="t('listener_urls')">
          <IosUrlList
            v-model="config.listener_urls"
            :protos="listenerProtos"
            default-url="tcp://0.0.0.0:11010"
            placeholder="0.0.0.0"
            :add-label="t('add_listener_url')"
            :sheet-title="t('listener_urls')"
            :disabled="!!props.readonly"
          />
        </IosGroup>

        <IosGroup :title="t('ios.tunnel_routing')">
          <div class="ios-row">
            <span class="ios-row-label">{{ t('dev_name') }}</span>
            <input
              v-model="config.dev_name"
              class="ios-input ios-input--mono"
              :disabled="!!props.readonly"
              autocapitalize="off"
              autocomplete="off"
              autocorrect="off"
              spellcheck="false"
            >
          </div>
          <div class="ios-row">
            <span class="ios-row-label">{{ t('mtu') }}</span>
            <input
              class="ios-input"
              inputmode="numeric"
              placeholder="1380"
              :disabled="!!props.readonly"
              :value="config.mtu ?? ''"
              @input="onMtuInput(($event.target as HTMLInputElement).value)"
            >
          </div>
          <div class="ios-row">
            <span class="ios-row-label">{{ t('instance_recv_bps_limit') }}</span>
            <input
              class="ios-input"
              inputmode="numeric"
              placeholder="0"
              :disabled="!!props.readonly"
              :value="recvLimitInput"
              @input="recvLimitInput = ($event.target as HTMLInputElement).value"
            >
          </div>
          <div class="ios-row">
            <span class="ios-row-label">{{ t('relay_network_whitelist') }}</span>
            <IosSwitch v-model="config.enable_relay_network_whitelist" :disabled="!!props.readonly" />
          </div>
          <IosChipsInput
            v-if="config.enable_relay_network_whitelist"
            :model-value="config.relay_network_whitelist ?? []"
            :placeholder="t('relay_network_whitelist')"
            :disabled="!!props.readonly"
            @update:model-value="config.relay_network_whitelist = $event"
          />
          <div class="ios-row">
            <span class="ios-row-label">{{ t('manual_routes') }}</span>
            <IosSwitch v-model="config.enable_manual_routes" :disabled="!!props.readonly" />
          </div>
          <IosChipsInput
            v-if="config.enable_manual_routes"
            :model-value="config.routes ?? []"
            placeholder="192.168.0.0/16"
            :disabled="!!props.readonly"
            @update:model-value="config.routes = $event"
          />
          <div class="ios-row">
            <span class="ios-row-label">{{ t('socks5') }}</span>
            <IosSwitch v-model="config.enable_socks5" :disabled="!!props.readonly" />
          </div>
          <div v-if="config.enable_socks5" class="ios-row">
            <span class="ios-row-label">{{ t('socks5') }} Port</span>
            <input
              class="ios-input"
              inputmode="numeric"
              placeholder="1080"
              :disabled="!!props.readonly"
              :value="config.socks5_port ?? 1080"
              @input="onSocksPortInput(($event.target as HTMLInputElement).value)"
            >
          </div>
          <div class="ios-row ios-row--label">
            <span class="ios-row-label ios-small ios-muted">{{ t('exit_nodes') }}</span>
          </div>
          <IosChipsInput
            :model-value="config.exit_nodes ?? []"
            placeholder="192.168.8.8"
            :disabled="!!props.readonly"
            @update:model-value="config.exit_nodes = $event"
          />
        </IosGroup>

        <IosGroup :title="t('mapped_listeners')">
          <IosUrlList
            v-model="config.mapped_listeners"
            :protos="PROTOS"
            default-url="tcp://0.0.0.0:11010"
            placeholder="0.0.0.0"
            :add-label="t('add_mapped_listener')"
            :sheet-title="t('mapped_listeners')"
            :disabled="!!props.readonly"
          />
        </IosGroup>

        <IosGroup v-if="!props.readonly" :title="t('config_file')">
          <button type="button" class="ios-row ios-row--button" @click="openToml">
            <span class="ios-row-icon ios-row-icon--blue">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17z" /><path d="M14 7l3 3" /></svg>
            </span>
            <span class="ios-row-label ios-blue">{{ t('web.device_management.edit_as_file') }}</span>
            <span class="ios-chevron" />
          </button>
          <button type="button" class="ios-row ios-row--button" @click="triggerImport">
            <span class="ios-row-icon ios-row-icon--green">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7.5 11 12 15.5 16.5 11" /><path d="M4.5 19.5h15" /></svg>
            </span>
            <span class="ios-row-label ios-blue">{{ t('web.device_management.import_config') }}</span>
            <span class="ios-chevron" />
          </button>
          <input ref="fileInput" class="ios-hidden-input" type="file" accept="*/*" @change="onImportFile">
        </IosGroup>
        <div v-if="!props.readonly" class="ios-btn-wrap" style="margin-bottom: 16px">
          <button type="button" class="ios-btn" :disabled="busy || credentialInvalid" @click="saveOnly">
            <span v-if="busy" class="ios-spinner" />
            {{ t('web.common.save') }}
          </button>
        </div>
      </template>

      <!-- ================= ACL ================= -->
      <template v-else>
        <IosAclEditor v-if="config.acl" v-model="config.acl" :disabled="!!props.readonly" />
        <div v-else class="ios-empty" style="padding-top: 28px">
          <div class="ios-empty-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4.5 6v5.6c0 4.3 3 7.6 7.5 9.4 4.5-1.8 7.5-5.1 7.5-9.4V6z" /><path d="m8.8 12 2.2 2.2 4.2-4.4" /></svg>
          </div>
          <button
            v-if="!props.readonly"
            type="button"
            class="ios-btn ios-btn--tinted"
            style="width: auto; padding: 0 22px; min-height: 38px; margin-top: 4px"
            @click="aclEnable"
          >
            {{ t('acl.enabled') }}
          </button>
        </div>
      </template>
    </template>
  </div>

  <!-- 端口转发编辑弹层 -->
  <div v-if="pfVisible && pfDraft" class="ios-overlay" @click.self="pfVisible = false">
    <div class="ios-sheet">
      <div class="ios-sheet-head">
        <button type="button" class="ios-sheet-btn" @click="pfVisible = false">{{ t('web.common.cancel') }}</button>
        <h3 class="ios-sheet-title">{{ t('edit_port_forward') }}</h3>
        <button type="button" class="ios-sheet-btn ios-sheet-btn--right" @click="savePf">{{ t('web.common.save') }}</button>
      </div>
      <div class="ios-sheet-body">
        <IosGroup>
          <div class="ios-row" style="flex-wrap: wrap">
            <span class="ios-row-label" style="flex-basis: 100%">{{ t('acl.rule.protocol') }}</span>
            <div style="flex: 1">
              <IosSegmented v-model="pfDraft.proto" :options="pfProtoOptions" />
            </div>
          </div>
          <div class="ios-row">
            <span class="ios-row-label">{{ t('port_forwards_bind_addr') }}</span>
            <input v-model="pfDraft.bind_ip" class="ios-input ios-input--mono" placeholder="0.0.0.0" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false">
          </div>
          <div class="ios-row">
            <span class="ios-row-label">Port</span>
            <input
              class="ios-input"
              inputmode="numeric"
              placeholder="65535"
              :value="pfDraft.bind_port"
              @input="pfDraft.bind_port = pfPort(($event.target as HTMLInputElement).value)"
            >
          </div>
          <div class="ios-row">
            <span class="ios-row-label">{{ t('port_forwards_dst_addr') }}</span>
            <input v-model="pfDraft.dst_ip" class="ios-input ios-input--mono" placeholder="10.126.126.1" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false">
          </div>
          <div class="ios-row">
            <span class="ios-row-label">Port</span>
            <input
              class="ios-input"
              inputmode="numeric"
              placeholder="65535"
              :value="pfDraft.dst_port"
              @input="pfDraft.dst_port = pfPort(($event.target as HTMLInputElement).value)"
            >
          </div>
        </IosGroup>
      </div>
    </div>
  </div>

  <!-- TOML 文件编辑弹层 -->
  <div v-if="tomlVisible" class="ios-overlay" @click.self="tomlVisible = false">
    <div class="ios-sheet ios-sheet--tall">
      <div class="ios-sheet-head">
        <button type="button" class="ios-sheet-btn" @click="tomlVisible = false">{{ t('web.common.cancel') }}</button>
        <h3 class="ios-sheet-title">{{ t('config_file') }}</h3>
        <button type="button" class="ios-sheet-btn ios-sheet-btn--right" :disabled="tomlBusy || props.readonly" @click="saveToml">
          {{ t('web.common.save') }}
        </button>
      </div>
      <div class="ios-sheet-body ios-sheet-body--fill" style="padding: 12px 14px 20px">
        <div v-if="tomlBusy && !tomlText" class="ios-empty">
          <div class="ios-spinner ios-spinner--blue" />
        </div>
        <textarea v-model="tomlText" class="ios-textarea" :readonly="props.readonly" spellcheck="false" autocapitalize="off" autocorrect="off" />
        <div v-if="tomlError" class="ios-banner ios-banner--red" style="margin: 10px 0 0">{{ tomlError }}</div>
        <div class="ios-inline-actions" style="margin: 10px 0 0">
          <button type="button" class="ios-btn ios-btn--gray ios-btn--small" style="flex: 1" :disabled="!tomlText" @click="copyToml">
            {{ t('vpn_portal_copy_client_config') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>