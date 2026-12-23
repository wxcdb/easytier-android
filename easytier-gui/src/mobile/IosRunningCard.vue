<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Api, NetworkTypes, StatusDisplay, Utils } from 'easytier-frontend-lib/core'
import IosTrafficChart from './IosTrafficChart.vue'
import { formatBytes, formatRate } from './ui'

const props = defineProps<{
  api?: Api.RemoteClient
  instanceId: string
  /** When provided (even null), the parent owns polling and passes its state in. */
  info?: NetworkTypes.NetworkInstance | null
  label?: string
  interactive?: boolean
  showMeta?: boolean
}>()

const emit = defineEmits<{
  (e: 'open'): void
}>()

const { t } = useI18n()

const ownInfo = ref<NetworkTypes.NetworkInstance | null>(null)
const currentInfo = computed<NetworkTypes.NetworkInstance | null>(() =>
  props.info !== undefined ? props.info : ownInfo.value,
)

const detail = computed(() => currentInfo.value?.detail)
const myNodeInfo = computed(() => detail.value?.my_node_info)
const errorMsg = computed(() => currentInfo.value?.error_msg || '')
const running = computed(() => currentInfo.value?.running ?? false)
const virtualIpText = computed(() => myNodeInfo.value?.virtual_ipv4 ? Utils.ipv4InetToString(myNodeInfo.value.virtual_ipv4) : '-')

const peerRouteInfos = computed<NetworkTypes.PeerRoutePair[]>(() => {
  if (!currentInfo.value) return []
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

// ---- live traffic sampling ----
const SAMPLES = 60
const uploadSamples = ref<number[]>(Array.from({ length: SAMPLES }, () => 0))
const downloadSamples = ref<number[]>(Array.from({ length: SAMPLES }, () => 0))
const uploadRate = ref(0)
const downloadRate = ref(0)
let prevTx = 0
let prevRx = 0
let prevSampleAt = 0
let lastInstanceId = ''

function resetTraffic() {
  prevTx = 0
  prevRx = 0
  prevSampleAt = 0
  uploadRate.value = 0
  downloadRate.value = 0
  uploadSamples.value = Array.from({ length: SAMPLES }, () => 0)
  downloadSamples.value = Array.from({ length: SAMPLES }, () => 0)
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

const totalUpload = computed(() => txGlobalSum())
const totalDownload = computed(() => rxGlobalSum())
const hasTraffic = computed(() => uploadSamples.value.some(v => v > 0) || downloadSamples.value.some(v => v > 0))

const remotePeers = computed(() => detail.value?.peer_route_pairs ?? [])
const directCount = computed(() => remotePeers.value.filter(p => (p.route?.cost ?? 99) <= 1).length)

const transportText = computed(() => {
  const urls = (myNodeInfo.value?.listeners ?? [])
    .map(l => l.url)
    .filter(u => /^(udp|tcp|wg|ws|wss|quic):\/\//i.test(u))
  const url = urls.find(u => /^udp:\/\//i.test(u)) || urls[0]
  if (!url) return '-'
  const m = url.match(/^([a-z0-9+.-]+):\/\/.*:(\d+)\/?$/i)
  if (m) return `${m[1].toUpperCase()} · ${m[2]}`
  try {
    const u = new URL(url)
    return u.protocol.replace(':', '').toUpperCase()
  } catch {
    return url
  }
})

const natText = computed(() => StatusDisplay.udpNatTypeName(myNodeInfo.value?.stun_info) || '-')

watch(currentInfo, (next) => {
  if (props.instanceId !== lastInstanceId) {
    lastInstanceId = props.instanceId
    resetTraffic()
  }
  if (!next) return
  if (!next.running) {
    uploadRate.value = 0
    downloadRate.value = 0
    return
  }
  sampleTraffic()
})

// ---- self polling (home tab) ----
let disposed = false
let timer = 0
let polling = false

async function poll() {
  if (!props.api || polling || disposed) return
  polling = true
  try {
    const id = props.instanceId
    const data = await props.api.get_network_info(id)
    if (disposed) return
    ownInfo.value = {
      instance_id: id,
      running: data?.running ?? false,
      error_msg: data?.error_msg ?? '',
      detail: data,
    }
  } catch (e) {
    console.debug('running card poll failed', e)
  } finally {
    polling = false
  }
}

onMounted(() => {
  lastInstanceId = props.instanceId
  if (props.info === undefined && props.api) {
    void poll()
    timer = window.setInterval(() => { void poll() }, 1000)
  }
})

onUnmounted(() => {
  disposed = true
  if (timer) window.clearInterval(timer)
  timer = 0
})

function onTap() {
  if (props.interactive) emit('open')
}
</script>

<template>
  <div class="ios-summary ios-running-card" :class="{ 'ios-running-card--tap': interactive }" @click="onTap">
    <div class="ios-summary-top">
      <span class="ios-status-dot" :class="{ 'ios-status-dot--on': running }" />
      <span class="ios-summary-title">{{ t(running ? 'running' : 'network_stopped') }}</span>
      <span class="ios-grow" />
      <span v-if="label" class="ios-small ios-muted ios-break">{{ label }}</span>
      <span v-else-if="showMeta && remotePeers.length" class="ios-small ios-muted">
        {{ t('ios.direct') }} {{ directCount }}/{{ remotePeers.length }}
      </span>
    </div>
    <div class="ios-summary-ip ios-mono">{{ virtualIpText }}</div>
    <div class="ios-summary-sub">{{ myNodeInfo?.hostname || '-' }} · v{{ myNodeInfo?.version || '-' }}</div>

    <template v-if="!errorMsg">
      <div class="ios-running-divider" />
      <div class="ios-running-chart">
        <div v-if="!hasTraffic" class="ios-chart-empty">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l5-5 4 3 6-7 3 3" /><path d="M3 21h18" /></svg>
          <span>{{ t('ios.traffic_empty') }}</span>
        </div>
        <IosTrafficChart v-else :upload="uploadSamples" :download="downloadSamples" />
      </div>
      <div class="ios-stat-grid ios-running-stats">
        <div class="ios-stat">
          <div class="ios-stat-label">
            <span class="ios-dot" style="width: 7px; height: 7px; background: var(--ios-blue)" />
            {{ t('download') }}
          </div>
          <div class="ios-stat-value" style="color: var(--ios-blue)">{{ formatRate(downloadRate) }}</div>
          <div class="ios-small ios-muted">{{ formatBytes(totalDownload) }}</div>
        </div>
        <div class="ios-stat">
          <div class="ios-stat-label">
            <span class="ios-dot" style="width: 7px; height: 7px; background: var(--ios-green)" />
            {{ t('upload') }}
          </div>
          <div class="ios-stat-value" style="color: var(--ios-green)">{{ formatRate(uploadRate) }}</div>
          <div class="ios-small ios-muted">{{ formatBytes(totalUpload) }}</div>
        </div>
      </div>

      <div v-if="showMeta" class="ios-running-meta">
        <div class="ios-running-meta-row">
          <span>{{ t('ios.transport') }}</span>
          <b>{{ transportText }}</b>
        </div>
        <div class="ios-running-meta-row">
          <span>{{ t('nat_type') }}</span>
          <b>{{ natText }}</b>
        </div>
        <div class="ios-running-meta-row">
          <span>{{ t('ios.core_version') }}</span>
          <b>EasyTier v{{ myNodeInfo?.version || '-' }}</b>
        </div>
      </div>
    </template>
  </div>
</template>