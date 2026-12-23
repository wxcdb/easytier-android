<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  upload: number[]
  download: number[]
}>()

const W = 320
const H = 96
const PAD = 4

const maxValue = computed(() => {
  let max = 1
  for (const v of [...props.upload, ...props.download]) {
    if (Number.isFinite(v) && v > max) max = v
  }
  return max
})

function linePath(values: number[]): string {
  if (values.length < 2) return ''
  const step = (W - PAD * 2) / (values.length - 1)
  return values.map((v, i) => {
    const x = PAD + i * step
    const y = H - PAD - Math.min(1, Math.max(0, v / maxValue.value)) * (H - PAD * 2)
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
}

function areaPath(values: number[]): string {
  if (values.length < 2) return ''
  const step = (W - PAD * 2) / (values.length - 1)
  const line = linePath(values)
  const lastX = PAD + (values.length - 1) * step
  return `${line} L${lastX.toFixed(1)},${H - PAD} L${PAD},${H - PAD} Z`
}

const downloadLine = computed(() => linePath(props.download))
const uploadLine = computed(() => linePath(props.upload))
const downloadArea = computed(() => areaPath(props.download))
const uploadArea = computed(() => areaPath(props.upload))
</script>

<template>
  <svg class="ios-chart" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" role="img" aria-label="traffic">
    <defs>
      <linearGradient id="iosTrafficDl" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--ios-blue)" stop-opacity="0.3" />
        <stop offset="100%" stop-color="var(--ios-blue)" stop-opacity="0" />
      </linearGradient>
      <linearGradient id="iosTrafficUl" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--ios-green)" stop-opacity="0.26" />
        <stop offset="100%" stop-color="var(--ios-green)" stop-opacity="0" />
      </linearGradient>
    </defs>
    <g stroke="var(--ios-sep)" stroke-width="0.5" stroke-dasharray="3 5">
      <line x1="0" :y1="H * 0.26" :x2="W" :y2="H * 0.26" />
      <line x1="0" :y1="H * 0.62" :x2="W" :y2="H * 0.62" />
      <line x1="0" :y1="H - 1" :x2="W" :y2="H - 1" />
    </g>
    <path v-if="downloadArea" :d="downloadArea" fill="url(#iosTrafficDl)" />
    <path v-if="uploadArea" :d="uploadArea" fill="url(#iosTrafficUl)" />
    <path v-if="downloadLine" :d="downloadLine" fill="none" stroke="var(--ios-blue)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
    <path v-if="uploadLine" :d="uploadLine" fill="none" stroke="var(--ios-green)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
  </svg>
</template>