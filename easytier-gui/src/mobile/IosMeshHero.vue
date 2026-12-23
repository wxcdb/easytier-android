<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Api, NetworkTypes, StatusDisplay, Utils } from 'easytier-frontend-lib/core'
import { formatBytes, formatRate } from './ui'

const props = defineProps<{
  api?: Api.RemoteClient
  instanceId: string
  /** When provided (even null), the parent owns polling and passes its state in. */
  info?: NetworkTypes.NetworkInstance | null
  networkName?: string
  interactive?: boolean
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
const running = computed(() => currentInfo.value?.running ?? false)
const displayName = computed(() => props.networkName?.trim() || myNodeInfo.value?.hostname || 'EasyTier')

const ipOnly = computed(() => {
  const ip = myNodeInfo.value?.virtual_ipv4
  if (!ip) return '-'
  return Utils.ipv4InetToString(ip).split('/')[0]
})

const remotePeers = computed<NetworkTypes.PeerRoutePair[]>(() => detail.value?.peer_route_pairs ?? [])
const directCount = computed(() => remotePeers.value.filter(p => (p.route?.cost ?? 99) <= 1).length)

function statsSum(item: NetworkTypes.PeerRoutePair, getter: (conn: NetworkTypes.PeerConnInfo) => number | undefined): number {
  if (!item.peer) return 0
  let sum = 0
  for (const conn of StatusDisplay.peerConns(item)) {
    const v = getter(conn)
    if (v !== undefined && Number.isFinite(v)) sum += v
  }
  return sum
}

function txGlobalSum(): number {
  return remotePeers.value.reduce((acc, p) => acc + statsSum(p, c => StatusDisplay.numericValue(c.stats?.tx_bytes)), 0)
}

function rxGlobalSum(): number {
  return remotePeers.value.reduce((acc, p) => acc + statsSum(p, c => StatusDisplay.numericValue(c.stats?.rx_bytes)), 0)
}

const totalDownload = computed(() => rxGlobalSum())
const totalUpload = computed(() => txGlobalSum())

// ---- live rates ----
const uploadRate = ref(0)
const downloadRate = ref(0)
let prevTx = 0
let prevRx = 0
let prevSampleAt = 0

function resetRates() {
  prevTx = 0
  prevRx = 0
  prevSampleAt = 0
  uploadRate.value = 0
  downloadRate.value = 0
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
}

watch(() => props.instanceId, () => resetRates())

watch(currentInfo, (next) => {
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
    console.debug('mesh hero poll failed', e)
  } finally {
    polling = false
  }
}

onMounted(() => {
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

// ---- topology layout ----
const W = 320
const H = 200
const PRESETS: Record<number, [number, number][]> = {
  1: [[80, 52]],
  2: [[66, 56], [254, 56]],
  3: [[56, 60], [264, 60], [160, 30]],
  4: [[62, 52], [258, 52], [62, 162], [258, 162]],
  5: [[60, 46], [260, 46], [36, 122], [284, 122], [160, 24]],
  6: [[60, 44], [260, 44], [34, 112], [286, 112], [74, 172], [246, 172]],
}

function peerPos(index: number, count: number): { x: number; y: number } {
  const preset = PRESETS[count]
  if (preset) return { x: preset[index][0], y: preset[index][1] }
  const angle = (-150 + (index * 360) / count) * Math.PI / 180
  return { x: 160 + Math.cos(angle) * 118, y: 112 + Math.sin(angle) * 74 }
}

function shortHost(name: string): string {
  const s = name || '-'
  return s.length > 14 ? `${s.slice(0, 13)}…` : s
}

const selfPos = computed(() => (remotePeers.value.length ? { x: 160, y: 118 } : { x: 160, y: 54 }))

const peerNodes = computed(() => remotePeers.value.map((item, i) => {
  const pos = peerPos(i, remotePeers.value.length)
  const cost = item.route?.cost ?? 0
  const relayed = cost > 1 || (item.route?.feature_flag?.avoid_relay_data ?? false)
  return {
    ...pos,
    hostname: shortHost(item.route?.hostname || ''),
    latency: StatusDisplay.latencyMs(item) || '',
    relayed,
    mx: (selfPos.value.x + pos.x) / 2,
    my: (selfPos.value.y + pos.y) / 2,
  }
}))

const viewBox = computed(() => `0 0 ${W} ${remotePeers.value.length ? H : 130}`)
const selfLabelY = computed(() => selfPos.value.y + 40)
</script>

<template>
  <div
    class="ios-hero ios-running-card"
    :class="{ 'ios-running-card--tap': interactive }"
    @click="onTap"
  >
    <div class="ios-hero-top">
      <span class="ios-hero-kicker">{{ displayName }}</span>
      <span class="ios-hero-state">
        <span class="ios-hero-state-dot" :class="{ 'is-off': !running }" />
        {{ t(running ? 'running' : 'network_stopped') }}
      </span>
    </div>
    <div class="ios-hero-title">{{ displayName }}</div>
    <div class="ios-hero-iplabel">{{ t('ios.hero_local_ip') }}</div>
    <div class="ios-hero-ip">{{ ipOnly }}</div>

    <svg class="ios-hero-topo" :viewBox="viewBox" preserveAspectRatio="xMidYMid meet" role="img" aria-label="mesh topology">
      <defs>
        <radialGradient id="iosHeroGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#ff5a1f" stop-opacity="0.28" />
          <stop offset="100%" stop-color="#ff5a1f" stop-opacity="0" />
        </radialGradient>
      </defs>

      <g v-for="(p, i) in peerNodes" :key="i">
        <line
          :x1="selfPos.x" :y1="selfPos.y" :x2="p.x" :y2="p.y"
          stroke="var(--hero-line)" :stroke-width="p.relayed ? 1 : 1.2"
          :stroke-dasharray="p.relayed ? '3 4' : undefined"
        />
        <line
          v-if="!p.relayed"
          :x1="selfPos.x" :y1="selfPos.y" :x2="p.x" :y2="p.y"
          stroke="#ff5a1f" stroke-width="1.6" stroke-linecap="round"
          stroke-dasharray="2 9" opacity="0.95"
        />
        <g v-if="p.relayed">
          <rect
            :x="p.mx - 4.2" :y="p.my - 4.2" width="8.4" height="8.4" rx="1.6"
            :transform="`rotate(45 ${p.mx} ${p.my})`"
            fill="var(--ios-card)" stroke="var(--hero-line)" stroke-width="1.2"
          />
          <text :x="p.mx - 10" :y="p.my - 9" text-anchor="end" class="ios-hero-topo-relay">{{ t('ios.hero_relay') }}</text>
        </g>

        <circle :cx="p.x" :cy="p.y" r="10" fill="none" stroke="var(--hero-line)" stroke-width="1" />
        <circle :cx="p.x" :cy="p.y" r="4.6" fill="var(--ios-text)" />
        <text :x="p.x" :y="p.y - 17" text-anchor="middle" class="ios-hero-topo-name">{{ p.hostname }}</text>
        <text v-if="p.latency" :x="p.x" :y="p.y + 25" text-anchor="middle" class="ios-hero-topo-lat">{{ p.latency }}</text>
      </g>

      <text v-if="!peerNodes.length" :x="160" :y="selfLabelY + 28" text-anchor="middle" class="ios-hero-topo-wait">{{ t('ios.hero_waiting') }}</text>

      <circle :cx="selfPos.x" :cy="selfPos.y" r="34" fill="url(#iosHeroGlow)" />
      <circle :cx="selfPos.x" :cy="selfPos.y" r="14.5" fill="rgba(255,90,31,0.12)" stroke="#ff5a1f" stroke-width="1.4" />
      <circle :cx="selfPos.x" :cy="selfPos.y" r="5.6" fill="#ff5a1f" />
      <text :x="selfPos.x" :y="selfLabelY" text-anchor="middle" class="ios-hero-topo-self">
        {{ t('status.local') }} · {{ shortHost(myNodeInfo?.hostname || '') }}
      </text>
    </svg>

    <div class="ios-hero-stats">
      <div class="ios-hero-stat">
        <span>{{ t('ios.hero_down') }}</span>
        <b>{{ formatRate(downloadRate) }}</b>
        <small>{{ formatBytes(totalDownload) }}</small>
      </div>
      <div class="ios-hero-stat">
        <span>{{ t('ios.hero_up') }}</span>
        <b>{{ formatRate(uploadRate) }}</b>
        <small>{{ formatBytes(totalUpload) }}</small>
      </div>
      <div class="ios-hero-stat">
        <span>{{ t('ios.direct') }}</span>
        <b>{{ directCount }}/{{ remotePeers.length }}</b>
      </div>
    </div>
  </div>
</template>