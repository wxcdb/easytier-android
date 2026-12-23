<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { exit } from '@tauri-apps/plugin-process'
import { Api, I18nUtils, Utils, uuidv4 } from 'easytier-frontend-lib/core'
import pkg from '~/../package.json'
import { GUIRemoteClient } from '~/modules/api'
import { bootstrapAndroidManagement } from '~/composables/android_management'
import {
  getEasytierVersion,
  getManagementStatus,
  initRpcConnection,
  initWebClient,
  isClientRunning,
  isWebClientConnected,
  sendConfigs,
  setLoggingLevel,
} from '~/composables/backend'
import { listenGlobalEvents } from '~/composables/event'
import { managementWarningDetails, type OperationOutcome } from '~/composables/management_status'
import {
  consumePendingMobileVpnTileAction,
  initMobileVpnService,
  setMobileVpnTileActionHandler,
  setMobileVpnErrorHandler,
  syncMobileVpnService,
} from '~/composables/mobile_vpn'
import { executeVpnTileAction } from '~/composables/mobile_vpn_tile'
import { loadMode, saveMode, type Mode } from '~/composables/mode'
import {
  loadLastNetworkInstanceId,
  loadVpnTileStoppedInstanceIds,
  saveLastNetworkInstanceId,
  saveVpnTileStoppedInstanceIds,
} from '~/composables/config'
import IosGroup from './IosGroup.vue'
import IosStatusPage from './IosStatusPage.vue'
import IosConfigPage from './IosConfigPage.vue'
import IosVpnPortalPage from './IosVpnPortalPage.vue'
import IosSettingsTab from './IosSettingsTab.vue'
import IosForwardTab from './IosForwardTab.vue'
import IosMeshHero from './IosMeshHero.vue'
import IosActionSheet from './IosActionSheet.vue'
import { iosToasts, showToast } from './toast'
import { iosDialogState, settleDialog, iosConfirm } from './dialog'
import { applyFontPref, applyThemePref, loadFontPref, loadThemePref, type FontPref, type ThemePref } from './appearance'
import { registerBackHandler } from './back'

const { t } = useI18n()

const api = new GUIRemoteClient()

// ---------------- app boot state ----------------
const booting = ref(true)
const bootError = ref('')
const managementReady = ref(false)
const clientRunning = ref(false)
const reconnecting = ref(false)
const currentMode = ref<Mode>({ mode: 'normal' })
const configServerConnected = ref(false)
const logLevel = ref('off')
const etVersion = ref('')
const aboutVisible = ref(false)
const themePref = ref<ThemePref>(loadThemePref())
const fontPref = ref<FontPref>(loadFontPref())

// ---------------- network list ----------------
const runningIds = ref<string[]>([])
const disabledIds = ref<string[]>([])
const metas = reactive<Record<string, Api.NetworkMeta>>({})
const forwardConfigs = reactive<Record<string, Record<string, any> | undefined>>({})
const forwardSavingId = ref('')
let forwardConfigsBusy = false
let forwardTickCount = 0
const selectedId = ref<string | undefined>(undefined)

const instanceIds = computed(() => [...new Set([...runningIds.value, ...disabledIds.value])])

function isRunningId(id: string): boolean {
  return runningIds.value.includes(id)
}

function networkTitle(id: string): string {
  return metas[id]?.network_name?.trim() || id.slice(0, 8)
}

async function refreshList() {
  if (!clientRunning.value) {
    runningIds.value = []
    disabledIds.value = []
    return
  }
  try {
    const resp = await api.list_network_instance_ids()
    const r = (resp.running_inst_ids ?? []).map(Utils.UuidToStr)
    const d = (resp.disabled_inst_ids ?? []).map(Utils.UuidToStr)
    runningIds.value = r
    disabledIds.value = d
    const ids = [...new Set([...r, ...d])]
    const missing = ids.filter(id => !metas[id])
    if (missing.length) {
      try {
        const res = await api.get_network_metas(missing)
        Object.assign(metas, res.metas ?? {})
      } catch (e) {
        console.debug('load network metas failed', e)
      }
    }
    for (const k of Object.keys(metas)) {
      if (!ids.includes(k)) delete metas[k]
    }
  } catch (e) {
    console.debug('refresh list failed', e)
  }
}

function permissionOf(id: string) {
  const perm = metas[id]?.config_permission ?? 0
  return {
    editable: Api.ConfigFilePermission.isEditable(perm),
    deletable: Api.ConfigFilePermission.isDeletable(perm),
    removeSaveable: Api.ConfigFilePermission.isRemoveSaveable(perm),
  }
}

// ---------------- navigation ----------------
type Route =
  | { name: 'status', id: string }
  | { name: 'config', id: string, isNew?: boolean }
  | { name: 'vpnportal', id: string }

const tab = ref<'home' | 'forward' | 'settings'>('home')
const stack = ref<Route[]>([])
const current = computed<Route | undefined>(() => stack.value[stack.value.length - 1])

function push(route: Route) {
  stack.value.push(route)
}

function back() {
  stack.value.pop()
}

function openNetwork(id: string) {
  selectedId.value = id
  push({ name: 'config', id })
}

function openStatus(id: string) {
  selectedId.value = id
  push({ name: 'status', id })
}

function newNetwork() {
  const id = uuidv4()
  push({ name: 'config', id, isNew: true })
}

function switchTab(next: 'home' | 'forward' | 'settings') {
  if (tab.value === next) {
    stack.value = []
    return
  }
  tab.value = next
  stack.value = []
  if (next === 'forward') {
    void refreshForwardConfigs()
  }
}

async function refreshForwardConfigs(force = false) {
  if (forwardConfigsBusy || !clientRunning.value) return
  const ids = instanceIds.value
  const targets = ids.filter(id => id !== forwardSavingId.value && (force || !forwardConfigs[id]))
  if (!targets.length) return
  forwardConfigsBusy = true
  try {
    for (const id of targets) {
      try {
        forwardConfigs[id] = await api.get_network_config(id) as unknown as Record<string, any>
      } catch (e) {
        console.debug('load forward config failed', id, e)
      }
    }
    for (const k of Object.keys(forwardConfigs)) {
      if (!ids.includes(k)) delete forwardConfigs[k]
    }
  } finally {
    forwardConfigsBusy = false
  }
}

const runningCarousel = ref<HTMLElement | null>(null)
const runningIndex = ref(0)

function onRunningScroll() {
  const el = runningCarousel.value
  if (!el) return
  const first = el.querySelector('.ios-running-card') as HTMLElement | null
  if (!first) return
  const step = first.offsetWidth + 10
  if (step <= 0) return
  const next = Math.round(el.scrollLeft / step)
  runningIndex.value = Math.max(0, Math.min(runningIds.value.length - 1, next))
}

watch(() => runningIds.value.length, (len) => {
  if (runningIndex.value > len - 1) runningIndex.value = Math.max(0, len - 1)
  if (len <= 1) runningIndex.value = 0
})

const forwardTitles = computed<Record<string, string>>(() => {
  const out: Record<string, string> = {}
  for (const id of instanceIds.value) out[id] = networkTitle(id)
  return out
})

const forwardEditable = computed<Record<string, boolean>>(() => {
  const out: Record<string, boolean> = {}
  for (const id of instanceIds.value) out[id] = permissionOf(id).editable
  return out
})

function selectNetwork(id: string) {
  selectedId.value = id
  saveLastNetworkInstanceId(id).catch(e => console.error('save last network id failed', e))
}

// ---------------- warnings / toast ----------------
let lastManagementWarning = ''
function reportManagementWarning(outcome?: OperationOutcome) {
  if (!outcome) return
  const detail = managementWarningDetails(outcome, key => t(key))
  if (detail && detail !== lastManagementWarning) {
    showToast(`${t('management_warning')}: ${detail}`, 'warn', 6000)
  }
  lastManagementWarning = detail
}

// ---------------- rpc / lifecycle ----------------
async function initWithMode(mode: Mode) {
  const running_inst_ids = (await api.list_network_instance_ids().catch(() => undefined))?.running_inst_ids ?? []
  let url: string | undefined
  if (mode.mode === 'normal' && mode.rpc_portal) {
    url = mode.rpc_portal
  } else if (mode.mode === 'remote' && mode.remote_rpc_address) {
    url = mode.remote_rpc_address
  } else if (mode.mode === 'service') {
    url = `tcp://${mode.rpc_portal.replace('0.0.0.0', '127.0.0.1')}`
  }
  await initRpcConnection(mode.mode === 'normal', url)
  await sendConfigs(running_inst_ids.map(Utils.UuidToStr))
  if (mode.mode === 'normal') {
    ;(mode as { config_server_url?: string }).config_server_url = (mode as { config_server_url?: string }).config_server_url || undefined
    await initWebClient((mode as { config_server_url?: string }).config_server_url).catch((e) => {
      console.debug('init web client failed', e)
    })
  }
  currentMode.value = mode
  try {
    await saveMode(mode)
  } catch (error) {
    // The mode is already applied; a preference write must not abort VPN setup.
    reportManagementWarning({ runtime_applied: true, persistence_warning: String(error) })
  }
  clientRunning.value = await isClientRunning().catch(() => false)
}

async function reconnectClient() {
  if (reconnecting.value) return
  reconnecting.value = true
  try {
    await initWithMode(currentMode.value)
    showToast(t('web.common.success'), 'success', 1800)
  } catch (e) {
    showToast(String(e), 'error', 6000)
  } finally {
    reconnecting.value = false
  }
}

async function handleTileAction(action: 'start' | 'stop') {
  try {
    const result = await executeVpnTileAction(action, api, {
      lastInstanceId: loadLastNetworkInstanceId() ?? undefined,
      stoppedInstanceIds: loadVpnTileStoppedInstanceIds(),
      saveStoppedInstanceIds: saveVpnTileStoppedInstanceIds,
      syncVpnService: syncMobileVpnService,
    })
    if (!result.instanceId) {
      showToast(`${t('vpn_tile_no_network')}: ${t('vpn_tile_no_network_description')}`, 'warn', 5000)
      return
    }
    selectedId.value = result.instanceId
    await saveLastNetworkInstanceId(result.instanceId)
    showToast(t(action === 'start' ? 'vpn_tile_started' : 'vpn_tile_stopped'), action === 'start' ? 'success' : 'info', 2500)
  } catch (error) {
    console.error('VPN tile action failed', action, error)
    showToast(t('vpn_tile_action_failed', { error: String(error) }), 'error', 6000)
  }
}

let cleanups: Array<() => void | Promise<void>> = []
let tickTimer = 0
let tickBusy = false

async function tick() {
  if (!managementReady.value || tickBusy || booting.value) return
  tickBusy = true
  try {
    const wasRunning = clientRunning.value
    const running = await isClientRunning().catch(() => false)
    clientRunning.value = running
    if (running) {
      const status = await getManagementStatus().catch(() => undefined)
      if (status) reportManagementWarning(status.last_outcome)
    } else if (wasRunning && !reconnecting.value && !booting.value) {
      void reconnectClient()
    }
    if (currentMode.value.mode === 'normal' && currentMode.value.config_server_url) {
      configServerConnected.value = await isWebClientConnected().catch(() => false)
    } else {
      configServerConnected.value = false
    }
    await refreshList()
    if (tab.value === 'forward') {
      forwardTickCount += 1
      if (forwardTickCount % 4 === 0) void refreshForwardConfigs(true)
    }
  } finally {
    tickBusy = false
  }
}

function startTick() {
  if (tickTimer) return
  tickTimer = window.setInterval(() => {
    void tick()
  }, 1000)
}

async function boot() {
  booting.value = true
  bootError.value = ''
  setMobileVpnErrorHandler(error => showToast(error, 'error', 6000))
  cleanups.push(() => setMobileVpnErrorHandler())
  try {
    await bootstrapAndroidManagement()
  } catch (error) {
    bootError.value = String(error)
    booting.value = false
    showToast(String(error), 'error', 6000)
    return
  }
  managementReady.value = true
  try {
    await initMobileVpnService()
  } catch (e) {
    console.error('easytier init vpn service failed', e)
  }
  try {
    cleanups.push(await listenGlobalEvents())
    cleanups.push(await listen<OperationOutcome>('management_warning', event => reportManagementWarning(event.payload)))
  } catch (e) {
    console.error('listen global events failed', e)
  }
  currentMode.value = loadMode()
  try {
    await initWithMode(currentMode.value)
  } catch (error) {
    showToast(String(error), 'error', 6000)
  }
  selectedId.value = loadLastNetworkInstanceId() ?? undefined
  setMobileVpnTileActionHandler(handleTileAction)
  cleanups.push(() => setMobileVpnTileActionHandler())
  try {
    await consumePendingMobileVpnTileAction()
    await syncMobileVpnService()
  } catch (e) {
    console.error('easytier sync vpn service failed', e)
  }
  await refreshList()
  booting.value = false
  startTick()
}

const unregisterBack = registerBackHandler(() => {
  if (aboutVisible.value) {
    aboutVisible.value = false
    return true
  }
  if (stack.value.length) {
    back()
    return true
  }
  if (tab.value !== 'home') {
    switchTab('home')
    return true
  }
  return false
})

onMounted(() => {
  void boot()
})

onUnmounted(() => {
  unregisterBack()
  if (tickTimer) window.clearInterval(tickTimer)
  tickTimer = 0
  for (const cleanup of cleanups) {
    try {
      void cleanup()
    } catch (e) {
      console.debug(e)
    }
  }
  cleanups = []
})

// ---------------- handlers from pages ----------------
function forwardErrText(e: unknown): string {
  if (e && typeof e === 'object') {
    const anyErr = e as { message?: string, response?: { data?: unknown } }
    if (anyErr.response?.data) return typeof anyErr.response.data === 'string' ? anyErr.response.data : JSON.stringify(anyErr.response.data)
    if (anyErr.message) return anyErr.message
  }
  return String(e)
}

async function onConfigSaved(payload: { id: string, ran: boolean }) {
  delete forwardConfigs[payload.id]
  forwardSavingId.value = ''
  try {
    await refreshList()
    if (payload.ran) {
      selectNetwork(payload.id)
      stack.value = [{ name: 'status', id: payload.id }]
      // the freshly started network may not appear in the list response yet
      if (!isRunningId(payload.id)) {
        runningIds.value = [...runningIds.value, payload.id]
      }
    } else {
      try {
        const res = await api.get_network_metas([payload.id])
        Object.assign(metas, res.metas ?? {})
      } catch (e) {
        console.debug(e)
      }
      if (!stack.value.length) {
        tab.value = 'home'
      }
      stack.value = []
    }
  } catch (e) {
    console.debug(e)
  }
}

async function onForwardSaveConfig(payload: { id: string, config: Record<string, any> }) {
  const id = payload.id
  if (!id || forwardSavingId.value) return
  const perm = metas[id]?.config_permission ?? 0
  if (!Api.ConfigFilePermission.isEditable(perm)) {
    showToast(t('ios.forward_readonly'), 'warn')
    return
  }
  const prev = forwardConfigs[id]
  const cfg = JSON.parse(JSON.stringify(payload.config)) as Record<string, any>
  if (Array.isArray(cfg.port_forwards)) {
    for (const pf of cfg.port_forwards) {
      pf.proto = (pf.proto || 'tcp').toLowerCase()
      pf.bind_ip = (pf.bind_ip || '').trim() || '0.0.0.0'
      pf.dst_ip = (pf.dst_ip || '').trim()
    }
  }
  const wasRunning = isRunningId(id)
  forwardConfigs[id] = cfg
  forwardSavingId.value = id
  try {
    if (wasRunning) {
      const remoteSave = Api.ConfigFilePermission.isRemoveSaveable(perm)
      await api.run_network(cfg as any, remoteSave)
      showToast(t('ios.saved_applied'), 'success')
    } else {
      await api.save_config(cfg as any)
      showToast(t('web.device_management.config_saved'), 'success')
    }
    try {
      await refreshList()
      if (wasRunning && !isRunningId(id)) {
        runningIds.value = [...new Set([...runningIds.value, id])]
      }
    } catch (e) {
      console.debug('refresh after forward save failed', e)
    }
  } catch (e) {
    if (prev) forwardConfigs[id] = prev
    showToast(forwardErrText(e), 'error', 5000)
  } finally {
    forwardSavingId.value = ''
  }
}

async function onConfigDeleted(id?: string) {
  if (id) delete forwardConfigs[id]
  stack.value = []
  await refreshList()
}

async function onStatusChanged() {
  await refreshList()
}

async function onStatusDeleted(id: string) {
  if (selectedId.value === id) selectedId.value = undefined
  delete forwardConfigs[id]
  stack.value = []
  await refreshList()
}

function onStatusEdit(id: string) {
  stack.value.push({ name: 'config', id })
}

function onStatusOpenVpnPortal(id: string) {
  stack.value.push({ name: 'vpnportal', id })
}

// ---------------- settings actions ----------------
async function onLanguage(lang: 'cn' | 'en') {
  await I18nUtils.loadLanguageAsync(lang)
}

function onTheme(value: ThemePref) {
  themePref.value = value
  applyThemePref(value)
}

function onFontSize(value: FontPref) {
  fontPref.value = value
  applyFontPref(value)
}

async function onConfigServer(url: string) {
  const mode = { ...currentMode.value } as Mode & { config_server_url?: string }
  if (mode.mode !== 'normal') return
  if ((mode.config_server_url ?? '') === url) return
  mode.config_server_url = url || undefined
  try {
    await initWithMode(mode)
    showToast(t('web.common.success'), 'success')
  } catch (e) {
    showToast(String(e), 'error', 5000)
  }
}

async function onLoggingLevel(level: string) {
  logLevel.value = level
  try {
    await setLoggingLevel(level)
  } catch (e) {
    showToast(String(e), 'error', 5000)
  }
}

async function onCopyLogDir() {
  try {
    const dir = await invoke<string>('get_log_dir_path')
    await writeText(dir)
    showToast(`${t('logging_copy_dir')}: ${dir}`, 'success')
  } catch (e) {
    showToast(String(e), 'error', 5000)
  }
}

function onAbout() {
  aboutVisible.value = true
  getEasytierVersion().then((v) => {
    etVersion.value = v
  }).catch(() => {})
}

async function onExit() {
  const ok = await iosConfirm({
    title: t('exit'),
    confirmText: t('web.common.confirm'),
    cancelText: t('web.common.cancel'),
  })
  if (!ok) return
  try {
    await exit(1)
  } catch (e) {
    showToast(String(e), 'error', 5000)
  }
}

const configServerStatus = computed<'connected' | 'connecting' | 'disconnected' | 'unknown'>(() => {
  if (currentMode.value.mode !== 'normal') return 'unknown'
  if (!currentMode.value.config_server_url) return 'disconnected'
  return configServerConnected.value ? 'connected' : 'connecting'
})

const statusRoute = computed(() => (current.value?.name === 'status' ? current.value : undefined))
const configRoute = computed(() => (current.value?.name === 'config' ? current.value : undefined))
const portalRoute = computed(() => (current.value?.name === 'vpnportal' ? current.value : undefined))
</script>

<template>
  <div class="ios-app">
    <!-- boot splash -->
    <div v-if="booting" class="ios-empty" style="flex: 1; justify-content: center">
      <div class="ios-spinner ios-spinner--blue" style="width: 28px; height: 28px" />
      <div class="ios-empty-text">EasyTier</div>
    </div>

    <!-- status page -->
    <template v-else-if="statusRoute">
      <IosStatusPage
        :key="statusRoute.id"
        :api="api"
        :instance-id="statusRoute.id"
        :meta="metas[statusRoute.id]"
        :editable="permissionOf(statusRoute.id).editable"
        :deletable="permissionOf(statusRoute.id).deletable"
        @back="back"
        @edit="onStatusEdit(statusRoute.id)"
        @open-vpnportal="onStatusOpenVpnPortal(statusRoute.id)"
        @changed="onStatusChanged"
        @deleted="onStatusDeleted"
      />
    </template>

    <!-- config page -->
    <template v-else-if="configRoute">
      <IosConfigPage
        :key="configRoute.id + (configRoute.isNew ? '-new' : '')"
        :api="api"
        :instance-id="configRoute.id"
        :is-new="configRoute.isNew"
        :is-disabled="true"
        :is-running="isRunningId(configRoute.id)"
        :meta="metas[configRoute.id]"
        :hostname="metas[configRoute.id]?.network_name || ''"
        @back="back"
        @saved="onConfigSaved"
        @deleted="onConfigDeleted"
      />
    </template>

    <!-- vpn portal page -->
    <template v-else-if="portalRoute">
      <IosVpnPortalPage
        :key="portalRoute.id"
        :api="api"
        :instance-id="portalRoute.id"
        :readonly="!permissionOf(portalRoute.id).editable"
        @back="back"
      />
    </template>

    <!-- root tabs -->
    <template v-else>
      <div class="ios-status-scrim" />
      <!-- Home tab -->
      <div v-if="tab === 'home'" class="ios-scroll ios-scroll--tabs">
        <div class="ios-home-head">
          <h1 class="ios-large-title">EasyTier</h1>
          <button
            v-if="clientRunning"
            type="button"
            class="ios-round-btn"
            :aria-label="t('web.network_list.create')"
            @click="newNetwork"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
          </button>
        </div>

        <!-- compact status card -->
        <div class="ios-summary">
          <div class="ios-summary-top">
            <span class="ios-status-dot" :class="{ 'ios-status-dot--on': clientRunning }" />
            <span class="ios-summary-title">{{ clientRunning ? t('ios.service_running') : t('ios.service_stopped') }}</span>
            <span class="ios-grow" />
            <span class="ios-small ios-muted ios-mono">v{{ pkg.version }}</span>
          </div>
          <div class="ios-summary-stats">
            <div class="ios-summary-stat">
              <b>{{ instanceIds.length }}</b>
              <span>{{ t('web.network_list.title') }}</span>
            </div>
            <div class="ios-summary-stat">
              <b>{{ runningIds.length }}</b>
              <span>{{ t('running') }}</span>
            </div>
          </div>
        </div>

        <!-- running network status + live traffic (only when something is running; swipe between cards when multiple) -->
        <template v-if="clientRunning && runningIds.length === 1">
          <IosMeshHero
            :api="api"
            :instance-id="runningIds[0]"
            :network-name="networkTitle(runningIds[0])"
            interactive
            @open="openStatus(runningIds[0])"
          />
        </template>
        <div v-else-if="clientRunning && runningIds.length > 1" class="ios-running-carousel-wrap">
          <div ref="runningCarousel" class="ios-running-carousel" @scroll.passive="onRunningScroll">
            <IosMeshHero
              v-for="id in runningIds"
              :key="`home-run-${id}`"
              :api="api"
              :instance-id="id"
              :network-name="networkTitle(id)"
              interactive
              @open="openStatus(id)"
            />
          </div>
          <div class="ios-running-dots">
            <span
              v-for="(id, i) in runningIds"
              :key="`dot-${id}`"
              class="ios-running-dot"
              :class="{ active: i === runningIndex }"
            />
          </div>
        </div>

        <!-- client not running -->
        <div v-if="!clientRunning && !booting" class="ios-empty" style="padding-top: 4px">
          <div class="ios-empty-icon">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></svg>
          </div>
          <div class="ios-empty-title">{{ t('client.not_running') }}</div>
          <div v-if="bootError" class="ios-empty-text ios-red ios-break">{{ bootError }}</div>
          <button
            type="button"
            class="ios-btn ios-btn--tinted"
            style="width: auto; min-height: 38px; padding: 0 22px; margin-top: 4px"
            :disabled="reconnecting"
            @click="reconnectClient"
          >
            <span v-if="reconnecting" class="ios-spinner" />
            {{ t('client.retry') }}
          </button>
        </div>

        <!-- empty network list -->
        <div v-else-if="clientRunning && instanceIds.length === 0" class="ios-empty" style="padding-top: 4px">
          <div class="ios-empty-icon">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2.4" /><circle cx="5" cy="19" r="2.4" /><circle cx="19" cy="19" r="2.4" /><path d="M12 7.4V12M12 12 5.8 16.9M12 12l6.2 4.9" /></svg>
          </div>
          <button
            type="button"
            class="ios-btn ios-btn--tinted"
            style="width: auto; min-height: 38px; padding: 0 22px; margin-top: 2px"
            @click="newNetwork"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
            {{ t('web.network_list.create') }}
          </button>
        </div>

        <!-- network list -->
        <IosGroup v-else-if="clientRunning" :title="`${t('web.network_list.title')} (${instanceIds.length})`">
          <button
            v-for="id in instanceIds"
            :key="id"
            type="button"
            class="ios-row ios-row--button ios-network-row"
            @click="openNetwork(id)"
          >
            <span class="ios-row-icon ios-row-icon--lg" :class="isRunningId(id) ? 'ios-row-icon--net' : 'ios-row-icon--net-off'">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2.4" /><circle cx="5" cy="19" r="2.4" /><circle cx="19" cy="19" r="2.4" /><path d="M12 7.4V12M12 12 5.8 16.9M12 12l6.2 4.9" /></svg>
            </span>
            <span class="ios-row-label">
              <span class="ios-network-name">{{ networkTitle(id) }}</span>
              <small class="ios-mono">{{ id }}</small>
            </span>
            <span class="ios-pill" :class="isRunningId(id) ? 'ios-pill--green' : 'ios-pill--gray'">
              {{ t(isRunningId(id) ? 'running' : 'network_stopped') }}
            </span>
            <span class="ios-chevron" />
          </button>
        </IosGroup>
      </div>

      <!-- Forwarding tab -->
      <IosForwardTab
        v-else-if="tab === 'forward'"
        :client-running="clientRunning"
        :instance-ids="instanceIds"
        :running-ids="runningIds"
        :titles="forwardTitles"
        :configs="forwardConfigs"
        :editable-ids="forwardEditable"
        :saving-id="forwardSavingId"
        @open-network="openNetwork"
        @save-config="onForwardSaveConfig"
        @open-vpnportal="onStatusOpenVpnPortal"
        @go-home="switchTab('home')"
      />

      <!-- Settings tab -->
      <div v-else class="ios-scroll ios-scroll--tabs">
        <div class="ios-large-title-row">
          <h1 class="ios-large-title">{{ t('settings') }}</h1>
        </div>
        <IosSettingsTab
          :mode="currentMode"
          :log-level="logLevel"
          :config-server-status="configServerStatus"
          :theme-pref="themePref"
          :font-pref="fontPref"
          @language="onLanguage"
          @theme="onTheme"
          @font-size="onFontSize"
          @config-server="onConfigServer"
          @logging-level="onLoggingLevel"
          @copy-log-dir="onCopyLogDir"
          @about="onAbout"
          @exit="onExit"
        />
      </div>

      <!-- tab bar -->
      <nav class="ios-tabbar">
        <button type="button" class="ios-tab" :class="tab === 'home' ? 'active' : ''" @click="switchTab('home')">
          <span class="ios-tab-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="5" r="2.4" /><circle cx="5" cy="19" r="2.4" /><circle cx="19" cy="19" r="2.4" />
              <path d="M12 7.4V12M12 12 5.8 16.9M12 12l6.2 4.9" />
            </svg>
          </span>
          <span>{{ t('web.network_list.title') }}</span>
        </button>
        <button type="button" class="ios-tab" :class="tab === 'forward' ? 'active' : ''" @click="switchTab('forward')">
          <span class="ios-tab-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M4 8h11M4 8l3-3M4 8l3 3" />
              <path d="M20 16H9m11 0-3-3m3 3-3 3" />
            </svg>
          </span>
          <span>{{ t('ios.forward') }}</span>
        </button>
        <button type="button" class="ios-tab" :class="tab === 'settings' ? 'active' : ''" @click="switchTab('settings')">
          <span class="ios-tab-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="3.2" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.7 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.08A1.7 1.7 0 0 0 10.2 3H10a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.08a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.56 1.03z" />
            </svg>
          </span>
          <span>{{ t('settings') }}</span>
        </button>
      </nav>
    </template>

    <!-- about sheet -->
    <div v-if="aboutVisible" class="ios-overlay" @click.self="aboutVisible = false">
      <div class="ios-sheet">
        <div class="ios-sheet-head">
          <span style="min-width: 52px" />
          <h3 class="ios-sheet-title">{{ t('about.title') }}</h3>
          <button type="button" class="ios-sheet-btn ios-sheet-btn--right" @click="aboutVisible = false">{{ t('close') }}</button>
        </div>
        <div class="ios-sheet-body">
          <IosGroup>
            <div class="ios-row">
              <span class="ios-row-label">EasyTier GUI</span>
              <span class="ios-row-value">v{{ pkg.version }}</span>
            </div>
            <div class="ios-row">
              <span class="ios-row-label">{{ t('about.version') }}</span>
              <span class="ios-row-value ios-mono">{{ etVersion || '-' }}</span>
            </div>
          </IosGroup>
        </div>
      </div>
    </div>

    <!-- action sheet host -->
    <IosActionSheet />

    <!-- dialog host -->
    <div v-if="iosDialogState.visible" class="ios-overlay ios-overlay--center" @click.self="settleDialog(false)">
      <div class="ios-alert" role="alertdialog">
        <div class="ios-alert-content">
          <div class="ios-alert-title">{{ iosDialogState.title }}</div>
          <div v-if="iosDialogState.message" class="ios-alert-message">{{ iosDialogState.message }}</div>
        </div>
        <div class="ios-alert-actions">
          <button
            v-if="iosDialogState.cancelText"
            type="button"
            @click="settleDialog(false)"
          >
            {{ iosDialogState.cancelText }}
          </button>
          <button
            type="button"
            class="strong"
            :class="iosDialogState.danger ? 'danger' : ''"
            @click="settleDialog(true)"
          >
            {{ iosDialogState.confirmText }}
          </button>
        </div>
      </div>
    </div>

    <!-- toast host -->
    <div class="ios-toast-host" :style="stack.length ? 'bottom: 28px' : ''">
      <div
        v-for="toast in iosToasts"
        :key="toast.id"
        class="ios-toast"
        :class="`ios-toast--${toast.kind}`"
      >
        <span class="ios-toast-dot" />
        <span>{{ toast.text }}</span>
      </div>
    </div>
  </div>
</template>