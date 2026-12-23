<script setup lang="ts">
import { defineAsyncComponent, onBeforeMount } from 'vue'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { type } from '@tauri-apps/plugin-os'
import pkg from '~/../package.json'

const isAndroid = type() === 'android'

const AndroidApp = defineAsyncComponent(() => import('~/mobile/IosApp.vue'))
const DesktopApp = defineAsyncComponent(() => import('~/components/DesktopApp.vue'))

onBeforeMount(async () => {
  if (!isAndroid) {
    await getCurrentWindow().setTitle(`Easytier GUI: v${pkg.version}`)
  }
})
</script>

<template>
  <AndroidApp v-if="isAndroid" />
  <DesktopApp v-else />
</template>