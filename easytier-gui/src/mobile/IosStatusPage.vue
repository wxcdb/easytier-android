<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Api, NetworkTypes, StatusDisplay, Utils } from 'easytier-frontend-lib/core'
import IosGroup from './IosGroup.vue'
import IosMeshHero from './IosMeshHero.vue'
import IosTrafficChart from './IosTrafficChart.vue'
import { showToast } from './toast'
import { iosConfirm } from './dialog'
import { registerBackHandler } from './back'
import { formatBytes, formatTime } from './ui'

const props = defineProps<{
  api: Api.RemoteClient
  instanceId: string
  meta?: Api.NetworkMeta
  editable: boolean
  deletable: boolean
}>()

const emit = defineEmits<{
  (e: 'back'): void
  (e: 'edit'): void
  (e: 'open-vpnportal'): void
  (e: 'changed'): void
  (e: 'deleted', id: string): void
}>()

const { t } = useI18n()

const info = ref<NetworkTypes.NetworkInstance | null>(null)
const eventsVisible = ref(false)
const showNodeDetails = ref(false)
const vpnPortalEnabled = ref(false)
const busy = ref(false)

const detail = computed(() => info.value?.detail)
const myNodeInfo = computed(() => detail.value?.my_node_info)
const errorMsg = computed(() => info.value?.error_msg || '')

const peerRouteInfos = computed<NetworkTypes.PeerRoutePair[]>(() => {
  if (!info.value) return []
  const node = myNodeInfo.value
  return [
    {
      route: {
        peer_id: node?.peer_id ?? 0,
        ipv4_addr: node?.virtual_ipv4 ?? null,
        next_hop_peer_id: 0,
        cost: 0,
        proxy_cidrs: [],
        hostname: node?.hostname ?? '',
        stun_info: node?.stun_info,
        inst_id: '',
        version: node?.version ?? '',
      },
    },
    ...(detail.value?.peer_route_pairs || []),
  ]
})

function routeCost(item: NetworkTypes.PeerRoutePair): string {
  const cost = item.route?.cost
  if (!cost) return t('status.local')
  return cost === 1 ? 'p2p' : `relay(${cost})`
}

function ipFormat(item: NetworkTypes.PeerRoutePair): string {
  const ip = item.route?.ipv4_addr
  if (typeof ip === 'string') return ip
  return ip ? Utils.ipv4InetToString(ip) : ''
}

function versionOf(item: NetworkTypes.PeerRoutePair): string {
  return item.route?.version ? item.route.version : 'unknown'
}

function oneTunnelProto(tunnel?: NetworkTypes.TunnelInfo): string {
  if (!tunnel) return ''
  const localAddr = tunnel.local_addr
  let isIPv6 = false
  if (localAddr?.url) {
    try {
      const urlObj = new URL(localAddr.url, 'http://dummy')
      isIPv6 = /^\[.*:.*\]$/.test(urlObj.hostname)
    } catch {
      isIPv6 = localAddr.url.includes('[')
    }
  }
  return isIPv6 ? `${tunnel.tunnel_type}6` : tunnel.tunnel_type
}

function tunnelProto(item: NetworkTypes.PeerRoutePair): string {
  return [...new Set(StatusDisplay.peerConns(item).map(c => oneTunnelProto(c.tunnel)))].join(',')
}

function peerNatType(item: NetworkTypes.PeerRoutePair): string {
  return StatusDisplay.udpNatTypeName(item.route?.stun_info)
}

function isPublicServerRoute(item: NetworkTypes.PeerRoutePair): boolean {
  return item.route?.feature_flag?.is_public_server ?? false
}

function shouldAvoidRelayData(item: NetworkTypes.PeerRoutePair): boolean {
  return item.route?.feature_flag?.avoid_relay_data ?? false
}

function statsSum(item: NetworkTypes.PeerRoutePair, getter: (conn: NetworkTypes.PeerConnInfo) => number | undefined): number | undefined {
  if (!item.peer) return undefined
  let sum = 0
  let has = false
  for (const conn of StatusDisplay.peerConns(item)) {
    const value = getter(conn)
    if (value === undefined || !Number.isFinite(value)) continue
    sum += value
    has = true
  }
  return has ? sum : undefined
}

function peerTx(item: NetworkTypes.PeerRoutePair): number | undefined {
  return statsSum(item, c => StatusDisplay.numericValue(c.stats?.tx_bytes))
}

function peerRx(item: NetworkTypes.PeerRoutePair): number | undefined {
  return statsSum(item, c => StatusDisplay.numericValue(c.stats?.rx_bytes))
}

function peerPath(item: NetworkTypes.PeerRoutePair): string {
  const cost = item.route?.cost ?? 0
  if (cost === 0) return t('status.local')
  const proto = tunnelProto(item)
  const kind = cost <= 1 ? t('ios.direct') : t('status.relay')
  return [proto, kind].filter(Boolean).join(' · ')
}

function peerTrafficText(item: NetworkTypes.PeerRoutePair): string {
  const tx = peerTx(item)
  const rx = peerRx(item)
  if (tx === undefined && rx === undefined) return '-'
  return `${formatBytes(tx ?? 0)} / ${formatBytes(rx ?? 0)}`
}

const remotePeers = computed(() => peerRouteInfos.value.slice(1))
const remoteCount = computed(() => remotePeers.value.length)

// ---- live traffic sampling ----
const SAMPLES = 60
const uploadSamples = ref<number[]>(Array.from({ length: SAMPLES }, () => 0))
const downloadSamples = ref<number[]>(Array.from({ length: SAMPLES }, () => 0))
const uploadRate = ref(0)
const downloadRate = ref(0)
let prevTx = 0
let prevRx = 0
let prevSampleAt = 0

function txGlobalSum(): number {
  let sum = 0
  for (const item of peerRouteInfos.value) {
    const v = statsSum(item, c => StatusDisplay.numericValue(c.stats?.tx_bytes))
    if (v) sum += v
  }
  return sum
}

function rxGlobalSum(): number {
  let sum = 0
  for (const item of peerRouteInfos.value) {
    const v = statsSum(item, c => StatusDisplay.numericValue(c.stats?.rx_bytes))
    if (v) sum += v
  }
  return sum
}

function sampleTraffic() {
  const now = Date.now()
  const curTx = txGlobalSum()
  const curRx = rxGlobalSum()
  if (!prevSampleAt) {
    prevTx = curTx
    prevRx = curRx
    prevSampleAt = now
    return
  }
  const dt = Math.max(0.2, (now - prevSampleAt) / 1000)
  uploadRate.value = Math.max(0, (curTx - prevTx) / dt)
  downloadRate.value = Math.max(0, (curRx - prevRx) / dt)
  prevTx = curTx
  prevRx = curRx
  prevSampleAt = now
  uploadSamples.value = [...uploadSamples.value.slice(1), uploadRate.value]
  downloadSamples.value = [...downloadSamples.value.slice(1), downloadRate.value]
}

const hasTraffic = computed(() => uploadSamples.value.some(v => v > 0) || downloadSamples.value.some(v => v > 0))

const transportText = computed(() => {
  const urls = (myNodeInfo.value?.listeners ?? []).map(l => l.url).filter(u => /^(udp|tcp|wg|ws|wss|quic):\/\//i.test(u))
  const url = urls.find(u => /^udp:\/\//i.test(u)) || urls[0]
  if (!url) return '-'
  const m = url.match(/^([a-z0-9+.-]+):\/\/.*:(\d+)\/?$/i)
  if (m) return `${m[1].toUpperCase()} · ${m[2]}`
  return url
})

const natText = computed(() => StatusDisplay.udpNatTypeName(myNodeInfo.value?.stun_info) || '-')
const heroTitle = computed(() => props.meta?.network_name?.trim() || myNodeInfo.value?.hostname || 'EasyTier')

watch(info, (next) => {
  if (!next) return
  if (!next.running) {
    uploadRate.value = 0
    downloadRate.value = 0
    return
  }
  sampleTraffic()
})

// ---- node detail rows ----
function nodeDetailRows(): { k: string; v: string }[] {
  const node = myNodeInfo.value
  if (!node) return []
  const rows: { k: string; v: string }[] = []
  rows.push({ k: 'Peer ID', v: String(node.peer_id ?? '-') })
  if (detail.value?.dev_name) rows.push({ k: 'TUN Device Name', v: detail.value.dev_name })
  rows.push({ k: 'Virtual IPv4', v: Utils.ipv4InetToString(node.virtual_ipv4) })
  ;(node.ips?.interface_ipv4s ?? []).forEach((ip, idx) => rows.push({ k: `Local IPv4 ${idx}`, v: Utils.ipv4ToString(ip) }))
  ;(node.ips?.interface_ipv6s ?? []).forEach((ip, idx) => rows.push({ k: `Local IPv6 ${idx}`, v: Utils.ipv6ToString(ip) }))
  if (node.ips?.public_ipv4) rows.push({ k: 'Public IP', v: Utils.ipv4ToString(node.ips.public_ipv4) })
  if (node.ips?.public_ipv6) rows.push({ k: 'Public IPv6', v: Utils.ipv6ToString(node.ips.public_ipv6) })
  ;(node.listeners ?? []).forEach((listener, idx) => rows.push({ k: `Listener ${idx}`, v: listener.url }))
  const udpNat = StatusDisplay.udpNatTypeName(node.stun_info)
  if (udpNat) rows.push({ k: 'UDP NAT Type', v: udpNat })
  return rows
}

// ---- event log ----
interface EventItem {
  time: string
  key: string
  text: string
}

const events = computed<EventItem[]>(() => {
  const raw = detail.value?.events ?? []
  return [...raw].reverse().map((item) => {
    let parsed: Record<string, any> = {}
    try {
      parsed = JSON.parse(item)
    } catch {
      return { time: '', key: 'Unknown', text: item }
    }
    const payload = (parsed && typeof parsed === 'object' && parsed.event && typeof parsed.event === 'object') ? parsed.event : parsed
    const key = payload && typeof payload === 'object' ? (Object.keys(payload)[0] ?? 'Unknown') : 'Unknown'
    const known = key in NetworkTypes.EventType
    const value = payload?.[key]
    let text: string
    if (key === 'DhcpIpv4Changed' || key === 'DhcpIpv6Changed') {
      text = Array.isArray(value) ? `${value[0]} -> ${value[1] ?? ''}` : JSON.stringify(value)
    } else if (typeof value === 'string') {
      text = value
    } else if (value === undefined) {
      try {
        text = JSON.stringify(payload)
      } catch {
        text = String(payload)
      }
    } else {
      try {
        text = JSON.stringify(value)
      } catch {
        text = String(value)
      }
    }
    const time = parsed.time ? formatTime(Date.parse(parsed.time)) : ''
    return { time, key: known ? key : 'Unknown', text }
  })
})
function eventTitle(key: string): string {
  return key === 'Unknown' ? t('event.Unknown') : t(`event.${key}`)
}

// ---- polling ----
let disposed = false
let infoTimer = 0
let configTimer = 0

async function refreshInfo() {
  const id = props.instanceId
  try {
    const networkInfo = await props.api.get_network_info(id)
    if (disposed) return
    if (!networkInfo) {
      info.value = {
        instance_id: id,
        running: false,
        error_msg: t('web.device_management.network_info_unavailable'),
      }
      return
    }
    info.value = {
      instance_id: id,
      running: networkInfo.running ?? false,
      error_msg: networkInfo.error_msg ?? '',
      detail: networkInfo,
    }
  } catch (e) {
    console.debug('refresh network info failed', e)
  }
}

async function refreshConfig() {
  const id = props.instanceId
  try {
    const cfg = await props.api.get_network_config(id)
    if (disposed) return
    vpnPortalEnabled.value = !!cfg.vpn_portal_config && cfg.vpn_portal_config.enabled !== false
  } catch (e) {
    console.debug('refresh network config failed', e)
  }
}

let unregisterBack: (() => void) | undefined
onMounted(async () => {
  unregisterBack = registerBackHandler(() => {
    if (eventsVisible.value) {
      eventsVisible.value = false
      return true
    }
    return false
  })
  await Promise.all([refreshInfo(), refreshConfig()])
  infoTimer = window.setInterval(refreshInfo, 1000)
  configTimer = window.setInterval(refreshConfig, 10000)
})

onUnmounted(() => {
  unregisterBack?.()
  unregisterBack = undefined
  disposed = true
  window.clearInterval(infoTimer)
  window.clearInterval(configTimer)
})

// ---- actions ----
async function stopNetwork() {
  if (busy.value) return
  busy.value = true
  try {
    await props.api.update_network_instance_state(props.instanceId, true)
    showToast(t('vpn_tile_stopped'), 'info')
    emit('changed')
    emit('back')
  } catch (e) {
    showToast(String(e), 'error', 5000)
  } finally {
    busy.value = false
  }
}

async function deleteNetwork() {
  if (busy.value) return
  const ok = await iosConfirm({
    title: t('web.device_management.delete_network'),
    message: myNodeInfo.value?.hostname || props.meta?.network_name || props.instanceId,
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
    showToast(String(e), 'error', 5000)
  } finally {
    busy.value = false
  }
}

</script>

<template>
  <div class="ios-nav">
    <button type="button" class="ios-nav-back" @click="emit('back')">
      <svg viewBox="0 0 12 20" width="10" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2 L2 10 L10 18" /></svg>
      <span>{{ t('web.device_management.network') }}</span>
    </button>
  </div>

  <div class="ios-scroll">
    <div v-if="!info" class="ios-empty">
      <div class="ios-spinner ios-spinner--blue" />
    </div>

    <template v-else>
      <div v-if="errorMsg" class="ios-banner ios-banner--red">
        {{ errorMsg }}
      </div>

      <!-- hero mesh card -->
      <IosMeshHero :instance-id="instanceId" :info="info" :network-name="heroTitle" />

      <IosGroup v-if="!errorMsg" :title="t('ios.hero_traffic')">
        <div class="ios-running-chart ios-hero-chart-wrap">
          <div v-if="!hasTraffic" class="ios-chart-empty">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l5-5 4 3 6-7 3 3" /><path d="M3 21h18" /></svg>
            <span>{{ t('ios.traffic_empty') }}</span>
          </div>
          <IosTrafficChart v-else :upload="uploadSamples" :download="downloadSamples" />
        </div>
        <div class="ios-row ios-hero-meta-row">
          <span class="ios-row-label ios-muted">{{ t('ios.transport') }}</span>
          <span class="ios-row-value">{{ transportText }}</span>
        </div>
        <div class="ios-row ios-hero-meta-row">
          <span class="ios-row-label ios-muted">{{ t('nat_type') }}</span>
          <span class="ios-row-value">{{ natText }}</span>
        </div>
        <div class="ios-row ios-hero-meta-row">
          <span class="ios-row-label ios-muted">{{ t('ios.core_version') }}</span>
          <span class="ios-row-value">EasyTier v{{ myNodeInfo?.version || '-' }}</span>
        </div>
      </IosGroup>

      <!-- node info (merged: basic info + node details) -->
      <IosGroup v-if="!errorMsg" :title="t('my_node_info')">
        <button type="button" class="ios-row ios-row--button" @click="showNodeDetails = !showNodeDetails">
          <span class="ios-row-label">{{ showNodeDetails ? t('hide_node_details') : t('show_node_details') }}</span>
          <span class="ios-chevron" :class="{ 'ios-chevron--open': showNodeDetails }" />
        </button>
        <template v-if="showNodeDetails">
          <div class="ios-row">
            <span class="ios-row-label ios-muted">{{ t('hostname') }}</span>
            <span class="ios-row-value">{{ myNodeInfo?.hostname || '-' }}</span>
          </div>
          <div class="ios-row">
            <span class="ios-row-label ios-muted">{{ t('status.version') }}</span>
            <span class="ios-row-value">{{ myNodeInfo?.version || '-' }}</span>
          </div>
          <div class="ios-row">
            <span class="ios-row-label ios-muted">{{ t('web.device_management.network') }} ID</span>
            <span class="ios-row-value ios-row-value--mono">{{ props.instanceId }}</span>
          </div>
          <div v-for="row in nodeDetailRows()" :key="row.k" class="ios-row" style="min-height: 34px; padding-top: 5px; padding-bottom: 5px">
            <span class="ios-row-label ios-small ios-muted">{{ row.k }}</span>
            <span class="ios-row-value ios-row-value--mono ios-small">{{ row.v }}</span>
          </div>
        </template>
      </IosGroup>

      <!-- peers -->
      <IosGroup v-if="!errorMsg && remotePeers.length" :title="`${t('ios.mesh_devices')} (${remoteCount})`">
        <div
          v-for="(item, index) in remotePeers"
          :key="index"
          class="ios-row"
          style="align-items: stretch; flex-direction: column; gap: 9px; padding: 12px 14px"
        >
          <div class="ios-peer-head">
            <span class="ios-dot ios-dot--on" />
            <div class="ios-grow ios-peer-title">
              <span class="ios-name">{{ item.route?.hostname || '-' }}</span>
              <span v-if="isPublicServerRoute(item)" class="ios-pill ios-pill--blue">{{ t('status.server') }}</span>
              <span v-if="shouldAvoidRelayData(item)" class="ios-pill ios-pill--orange">{{ t('status.relay') }}</span>
            </div>
            <span v-if="StatusDisplay.latencyMs(item)" class="ios-pill ios-pill--blue">{{ StatusDisplay.latencyMs(item) }}</span>
            <span class="ios-pill" :class="(item.route?.cost ?? 0) <= 1 ? 'ios-pill--green' : 'ios-pill--orange'">{{ routeCost(item) }}</span>
          </div>
          <div class="ios-peer-sub">
            <span class="ios-mono">{{ ipFormat(item) || '-' }}</span>
            <span class="ios-muted">·</span>
            <span>v{{ versionOf(item) }}</span>
          </div>
          <div class="ios-peer-grid">
            <div class="ios-peer-kv">
              <span>{{ t('ios.peer_path') }}</span>
              <b>{{ peerPath(item) }}</b>
            </div>
            <div class="ios-peer-kv">
              <span>{{ t('loss_rate') }}</span>
              <b :class="{ 'ios-orange': StatusDisplay.lossRate(item) && StatusDisplay.lossRate(item) !== '0%' }">{{ StatusDisplay.lossRate(item) || '-' }}</b>
            </div>
            <div class="ios-peer-kv">
              <span>{{ t('ios.peer_traffic') }}</span>
              <b>{{ peerTrafficText(item) }}</b>
            </div>
            <div class="ios-peer-kv">
              <span>{{ t('nat_type') }}</span>
              <b>{{ peerNatType(item) || '-' }}</b>
            </div>
            <div v-if="item.route?.proxy_cidrs?.length" class="ios-peer-kv ios-peer-kv--wide">
              <span>{{ t('proxy_cidrs') }}</span>
              <b class="ios-mono">{{ item.route.proxy_cidrs.join(', ') }}</b>
            </div>
          </div>
        </div>
      </IosGroup>

      <!-- actions -->
      <IosGroup :title="t('advanced_settings')">
        <button type="button" class="ios-row ios-row--button" @click="eventsVisible = true">
          <span class="ios-row-icon ios-row-icon--orange">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></svg>
          </span>
          <span class="ios-row-label ios-blue">{{ t('show_event_log') }}</span>
          <span class="ios-chevron" />
        </button>
        <button v-if="vpnPortalEnabled" type="button" class="ios-row ios-row--button" @click="emit('open-vpnportal')">
          <span class="ios-row-icon ios-row-icon--teal">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="11" rx="2" /><path d="M8 20h8M12 15v5" /></svg>
          </span>
          <span class="ios-row-label ios-blue">{{ t('vpn_portal_devices') }}</span>
          <span class="ios-chevron" />
        </button>
      </IosGroup>

      <IosGroup v-if="props.deletable" :title="t('web.network_detail.danger_zone')">
        <button type="button" class="ios-row ios-row--button ios-row--center ios-row--danger" :disabled="busy" @click="stopNetwork">
          <span class="ios-row-label">{{ t('web.device_management.disable_network') }}</span>
        </button>
        <button type="button" class="ios-row ios-row--button ios-row--center ios-row--danger" :disabled="busy" @click="deleteNetwork">
          <span class="ios-row-label">{{ t('web.device_management.delete_network') }}</span>
        </button>
      </IosGroup>
    </template>
  </div>

  <!-- Event log sheet -->
  <div v-if="eventsVisible" class="ios-overlay" @click.self="eventsVisible = false">
    <div class="ios-sheet ios-sheet--tall">
      <div class="ios-sheet-head">
        <button type="button" class="ios-sheet-btn" @click="eventsVisible = false">{{ t('close') }}</button>
        <h3 class="ios-sheet-title">{{ t('event_log') }}</h3>
        <span style="min-width: 52px" />
      </div>
      <div class="ios-sheet-body">
        <div v-if="!events.length" class="ios-empty">
          <div class="ios-empty-text">{{ t('event_log') }}</div>
        </div>
        <IosGroup v-else>
          <div
            v-for="(ev, index) in events"
            :key="index"
            class="ios-row"
            style="align-items: flex-start; flex-direction: column; gap: 3px; padding: 9px 14px"
          >
            <div class="ios-flex" style="width: 100%">
              <span class="ios-row-label ios-strong">{{ eventTitle(ev.key) }}</span>
              <span class="ios-event-time">{{ ev.time }}</span>
            </div>
            <span v-if="ev.text" class="ios-small ios-muted ios-mono ios-break" style="width: 100%">{{ ev.text }}</span>
          </div>
        </IosGroup>
      </div>
    </div>
  </div>
</template>
