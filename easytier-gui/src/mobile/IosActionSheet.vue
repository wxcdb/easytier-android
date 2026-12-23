<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { iosSheetState, settleActionSheet } from './sheet'

const { t } = useI18n()
</script>

<template>
  <div v-if="iosSheetState.visible" class="ios-as-overlay" @click.self="settleActionSheet(null)">
    <div class="ios-as" role="dialog" aria-modal="true">
      <div class="ios-as-card">
        <div v-if="iosSheetState.title" class="ios-as-title">{{ iosSheetState.title }}</div>
        <button
          v-for="opt in iosSheetState.options"
          :key="opt.value"
          type="button"
          class="ios-as-item"
          :class="{ 'is-selected': opt.value === iosSheetState.value }"
          @click="settleActionSheet(opt.value)"
        >
          <span class="ios-as-label">{{ opt.label }}</span>
          <svg
            v-if="opt.value === iosSheetState.value"
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
        </button>
      </div>
      <button type="button" class="ios-as-cancel" @click="settleActionSheet(null)">
        {{ t('web.common.cancel') }}
      </button>
    </div>
  </div>
</template>