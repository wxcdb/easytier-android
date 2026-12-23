<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import pkg from '~/../package.json'
import IosGroup from './IosGroup.vue'
import { iosActionSheet } from './sheet'
import type { Mode } from '~/composables/mode'

const props = defineProps<{
  mode: Mode
  logLevel: string
  configServerStatus: 'connected' | 'connecting' | 'disconnected' | 'unknown'
  configServerBusy?: boolean
  themePref: 'system' | 'light' | 'dark'
  fontPref: 'small' | 'standard' | 'large'
}>()

const emit = defineEmits<{
  (e: 'language', lang: 'cn' | 'en'): void
  (e: 'theme', value: 'system' | 'light' | 'dark'): void
  (e: 'font-size', value: 'small' | 'standard' | 'large'): void
  (e: 'config-server', url: string): void
  (e: 'logging-level', level: string): void
  (e: 'copy-log-dir'): void
  (e: 'about'): void
  (e: 'exit'): void
}>()

const { t, locale } = useI18n()

const configServerUrl = ref(props.mode.mode === 'normal' ? (props.mode.config_server_url ?? '') : '')
watch(() => props.mode, (m) => {
  if (m.mode === 'normal') configServerUrl.value = m.config_server_url ?? ''
}, { deep: true })

const canConfigServer = computed(() => props.mode.mode === 'normal' || props.mode.mode === 'service')

const configServerDirty = computed(() => {
  if (props.mode.mode !== 'normal') return false
  return (configServerUrl.value.trim() || '') !== (props.mode.config_server_url ?? '').trim()
})

const configServerStatusText = computed(() => {
  const raw = t(`config-server.${props.configServerStatus}`).replace(/^:\s*/, '').trim()
  return raw || '-'
})

const configServerPillClass = computed(() => {
  if (props.configServerStatus === 'connected') return 'ios-pill--green'
  if (props.configServerStatus === 'connecting') return 'ios-pill--orange'
  return 'ios-pill--gray'
})

const configServerIconClass = computed(() => {
  if (props.configServerStatus === 'connected') return 'ios-row-icon--green'
  if (props.configServerStatus === 'connecting') return 'ios-row-icon--orange'
  return 'ios-row-icon--gray'
})

const logLevels = ['off', 'warn', 'info', 'debug', 'trace']

async function pickLogLevel() {
  const value = await iosActionSheet({
    options: logLevels.map(level => ({ label: t(`logging_level_${level}`), value: level })),
    value: props.logLevel,
  })
  if (value && value !== props.logLevel) emit('logging-level', value)
}

function saveConfigServer() {
  emit('config-server', configServerUrl.value.trim())
}
</script>

<template>
  <div>
    <IosGroup :title="t('ios.appearance')">
      <div class="ios-row ios-row--stack">
        <span class="ios-row-label">{{ t('web.main.language') }}</span>
        <div class="ios-segmented" style="width: 100%">
          <button
            type="button"
            class="ios-segmented-item"
            :class="locale === 'cn' ? 'active' : ''"
            @click="emit('language', 'cn')"
          >
            简体中文
          </button>
          <button
            type="button"
            class="ios-segmented-item"
            :class="locale === 'en' ? 'active' : ''"
            @click="emit('language', 'en')"
          >
            English
          </button>
        </div>
      </div>
      <div class="ios-row ios-row--stack">
        <span class="ios-row-label">{{ t('ios.theme') }}</span>
        <div class="ios-segmented" style="width: 100%">
          <button
            type="button"
            class="ios-segmented-item"
            :class="themePref === 'system' ? 'active' : ''"
            @click="emit('theme', 'system')"
          >
            {{ t('ios.theme_system') }}
          </button>
          <button
            type="button"
            class="ios-segmented-item"
            :class="themePref === 'light' ? 'active' : ''"
            @click="emit('theme', 'light')"
          >
            {{ t('ios.theme_light') }}
          </button>
          <button
            type="button"
            class="ios-segmented-item"
            :class="themePref === 'dark' ? 'active' : ''"
            @click="emit('theme', 'dark')"
          >
            {{ t('ios.theme_dark') }}
          </button>
        </div>
      </div>
      <div class="ios-row ios-row--stack">
        <span class="ios-row-label">{{ t('ios.font_size') }}</span>
        <div class="ios-segmented" style="width: 100%">
          <button
            type="button"
            class="ios-segmented-item"
            :class="fontPref === 'small' ? 'active' : ''"
            @click="emit('font-size', 'small')"
          >
            {{ t('ios.font_small') }}
          </button>
          <button
            type="button"
            class="ios-segmented-item"
            :class="fontPref === 'standard' ? 'active' : ''"
            @click="emit('font-size', 'standard')"
          >
            {{ t('ios.font_standard') }}
          </button>
          <button
            type="button"
            class="ios-segmented-item"
            :class="fontPref === 'large' ? 'active' : ''"
            @click="emit('font-size', 'large')"
          >
            {{ t('ios.font_large') }}
          </button>
        </div>
      </div>
    </IosGroup>

    <IosGroup v-if="canConfigServer" :title="t('config-server.title')">
      <div class="ios-row">
        <span class="ios-row-icon" :class="configServerIconClass">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 9a14.5 14.5 0 0 1 19 0M5.6 12.4a10 10 0 0 1 12.8 0M8.8 15.7a5.2 5.2 0 0 1 6.4 0" /><circle cx="12" cy="19.2" r="1.1" fill="currentColor" stroke="none" /></svg>
        </span>
        <span class="ios-row-label">{{ t('config-server.connection_status') }}</span>
        <span class="ios-pill" :class="configServerPillClass">{{ configServerStatusText }}</span>
      </div>
      <div v-if="mode.mode === 'normal'" class="ios-row ios-row--stack">
        <div class="ios-row-stack-head">
          <span class="ios-row-icon ios-row-icon--indigo">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4.2 4.2 0 0 0 5.9 0l3-3a4.2 4.2 0 1 0-5.9-5.9l-1.2 1.2" /><path d="M14 10a4.2 4.2 0 0 0-5.9 0l-3 3a4.2 4.2 0 1 0 5.9 5.9l1.2-1.2" /></svg>
          </span>
          <span class="ios-row-label">{{ t('web.common.address') }}</span>
        </div>
        <input
          v-model="configServerUrl"
          class="ios-field ios-address-field"
          :placeholder="t('ios.config_server_placeholder')"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          inputmode="url"
        />
      </div>
      <button
        v-if="mode.mode === 'normal'"
        type="button"
        class="ios-row ios-row--button ios-row--center"
        :class="{ 'is-idle': !configServerDirty && !props.configServerBusy }"
        :disabled="!configServerDirty || props.configServerBusy"
        @click="saveConfigServer"
      >
        <span class="ios-row-label">{{ t('web.common.save') }}</span>
      </button>
    </IosGroup>

    <IosGroup :title="t('logging')">
      <button type="button" class="ios-row ios-row--button ios-row--chevron" @click="pickLogLevel">
        <span class="ios-row-icon ios-row-icon--orange">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></svg>
        </span>
        <span class="ios-row-label">{{ t('mode.log_level') }}</span>
        <span class="ios-row-value">{{ t(`logging_level_${logLevel}`) }}</span>
        <span class="ios-chevron" />
      </button>
      <button type="button" class="ios-row ios-row--button" @click="emit('copy-log-dir')">
        <span class="ios-row-icon ios-row-icon--teal">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2.2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg>
        </span>
        <span class="ios-row-label ios-blue">{{ t('logging_copy_dir') }}</span>
      </button>
    </IosGroup>

    <IosGroup>
      <button type="button" class="ios-row ios-row--button" @click="emit('about')">
        <span class="ios-row-icon ios-row-icon--indigo">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.6h.01" /></svg>
        </span>
        <span class="ios-row-label">EasyTier</span>
        <span class="ios-row-value">v{{ pkg.version }}</span>
        <span class="ios-chevron" />
      </button>
    </IosGroup>

    <IosGroup>
      <button type="button" class="ios-row ios-row--button ios-row--center ios-row--danger" @click="emit('exit')">
        <span class="ios-row-label">{{ t('exit') }}</span>
      </button>
    </IosGroup>
  </div>
</template>