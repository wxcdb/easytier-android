<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { Api, NetworkTypes, QRCode, VpnPortal, uuidv4 } from 'easytier-frontend-lib/core'
import IosGroup from './IosGroup.vue'
import { showToast } from './toast'
import { iosConfirm } from './dialog'
import { registerBackHandler } from './back'

const props = defineProps<{
  api: Api.RemoteClient
  instanceId: string
  readonly?: boolean
}>()

const emit = defineEmits<{
  (e: 'back'): void
}>()

const { t } = useI18n()

const instance = ref<NetworkTypes.NetworkInstance | null>(null)
const info = ref<NetworkTypes.VpnPortalInfo>()
const config = ref<NetworkTypes.NetworkConfig>()
const loading = ref(true)
const busy = ref(false)
const error = ref('')
const loadError = ref('')

const adding = ref(false)
const name = ref('')
const defaultName = ref('')
const address = ref('')
const prefix = ref<number | undefined>()
const groups = ref<string[]>([])
const showAdvanced = ref(false)

const selectedName = ref('')
const endpointOverride = ref('')
const copied = ref(false)
const showConfigText = ref(false)
const customEndpointOpen = ref(false)
const qrCode = ref('')
const qrError = ref('')

let refreshVersion = 0
let disposed = false
let refreshTimer = 0

const clients = computed(() => info.value?.clients ?? [])
const available = computed(() => info.value?.vpn_type === 'wireguard' && !!info.value.listener)
const groupOptions = computed(() => config.value?.acl?.acl_v1?.group?.declares.map(g => g.group_name) ?? [])
const usedIps = computed<Set<number>>(() => (instance.value ? VpnPortal.vpnPortalUsedIps(instance.value, clients.value) : new Set<number>()))
const clientName = computed(() => name.value.trim() || defaultName.value)
const validName = computed(() => /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(clientName.value)
  && !clients.value.some(client => client.name === clientName.value))
const validAddress = computed(() => VpnPortal.validVpnPortalAddress(address.value.trim(), prefix.value, usedIps.value))
const canAdd = computed(() => available.value && !props.readonly && validName.value && validAddress.value
  && clients.value.length < 64 && !busy.value)
const selectedClient = computed(() => clients.value.find(client => client.name === selectedName.value))
const automaticEndpoint = computed(() => VpnPortal.vpnPortalEndpoint(info.value?.listener ?? '', instance.value?.detail?.my_node_info))
const endpoint = computed(() => VpnPortal.normalizeVpnPortalEndpoint(
  endpointOverride.value || automaticEndpoint.value, VpnPortal.vpnPortalListener(info.value?.listener ?? '')?.port ?? '',
))
const clientConfig = computed(() => VpnPortal.vpnPortalClientConfig(selectedClient.value?.client_config ?? '', endpoint.value))

async function refresh() {
  if (disposed) return
  const version = ++refreshVersion
  try {
    const [portal, network] = await Promise.all([
      props.api.get_vpn_portal_info(props.instanceId),
      props.api.get_network_config(props.instanceId),
    ])
    if (disposed || version !== refreshVersion) return
    info.value = portal
    config.value = network
  } catch (cause) {
    if (!disposed && version === refreshVersion) throw cause
  }
}

async function tick() {
  if (busy.value) return
  try {
    await refresh()
    loadError.value = ''
  } catch (cause) {
    loadError.value = `${t('vpn_portal_load_failed')}: ${String(cause)}`
  } finally {
    loading.value = false
  }
}

let unregisterBack: (() => void) | undefined
onMounted(async () => {
  unregisterBack = registerBackHandler(() => {
    if (adding.value) {
      cancelAdd()
      return true
    }
    return false
  })
  try {
    const networkInfo = await props.api.get_network_info(props.instanceId)
    if (networkInfo) {
      instance.value = { instance_id: props.instanceId, running: networkInfo.running ?? false, error_msg: networkInfo.error_msg ?? '', detail: networkInfo }
    }
  } catch (e) {
    console.debug(e)
  }
  await tick()
  refreshTimer = window.setInterval(tick, 3000)
})

onUnmounted(() => {
  unregisterBack?.()
  unregisterBack = undefined
  disposed = true
  refreshVersion++
  window.clearInterval(refreshTimer)
})

function startAdd() {
  name.value = ''
  defaultName.value = `device-${uuidv4().slice(0, 8)}`
  if (instance.value) {
    const suggestion = VpnPortal.suggestVpnPortalAddress(instance.value, config.value?.vpn_portal_config?.clients ?? [], usedIps.value)
    address.value = suggestion.address
    prefix.value = suggestion.prefix
  } else {
    address.value = ''
    prefix.value = undefined
  }
  groups.value = []
  showAdvanced.value = prefix.value === undefined
  selectedName.value = ''
  error.value = ''
  adding.value = true
}

function cancelAdd() {
  adding.value = false
  error.value = ''
}

function toggleGroup(group: string) {
  if (busy.value) return
  if (groups.value.includes(group)) groups.value = groups.value.filter(g => g !== group)
  else groups.value = [...groups.value, group]
}

async function saveDevice() {
  if (!canAdd.value) return
  busy.value = true
  refreshVersion++
  error.value = ''
  const newName = clientName.value
  try {
    await props.api.add_vpn_portal_client(props.instanceId, {
      name: newName,
      virtual_ip: `${address.value.trim()}/${prefix.value}`,
      groups: groups.value,
    })
    adding.value = false
    selectedName.value = newName
    showConfigText.value = false
    await refresh()
    showToast(t('web.common.success'), 'success')
  } catch (cause) {
    error.value = `${t('vpn_portal_save_failed')}: ${String(cause)}`
  } finally {
    busy.value = false
  }
}

async function removeDevice(clientNameToRemove: string) {
  if (busy.value || props.readonly) return
  const ok = await iosConfirm({
    title: t('vpn_portal_remove_client'),
    message: `${clientNameToRemove}\n${t('vpn_portal_remove_confirm')}`,
    confirmText: t('web.common.delete'),
    cancelText: t('web.common.cancel'),
    danger: true,
  })
  if (!ok) return
  busy.value = true
  refreshVersion++
  error.value = ''
  try {
    await props.api.remove_vpn_portal_client(props.instanceId, clientNameToRemove)
    if (selectedName.value === clientNameToRemove) selectedName.value = ''
    await refresh()
  } catch (cause) {
    error.value = `${t('vpn_portal_remove_failed')}: ${String(cause)}`
  } finally {
    busy.value = false
  }
}

function stateKey(state: NetworkTypes.VpnPortalClientState | string): string {
  const normalized = typeof state === 'string'
    ? state.toLowerCase().replace('vpn_portal_client_state_', '')
    : NetworkTypes.VpnPortalClientState[state]?.toLowerCase()
  return `vpn_portal_state_${normalized ?? 'unspecified'}`
}

function statePillClass(state: NetworkTypes.VpnPortalClientState | string): string {
  const key = stateKey(state)
  if (key.endsWith('online')) return 'ios-pill--green'
  if (key.endsWith('connecting')) return 'ios-pill--orange'
  if (key.endsWith('error')) return 'ios-pill--red'
  return 'ios-pill--gray'
}

function selectClient(clientNameToSelect: string) {
  selectedName.value = clientNameToSelect
  adding.value = false
  showConfigText.value = false
  copied.value = false
  customEndpointOpen.value = false
}

watch(clientConfig, async (value, _, onCleanup) => {
  let active = true
  onCleanup(() => { active = false })
  qrCode.value = ''
  qrError.value = ''
  copied.value = false
  if (!value) return
  try {
    const svg = await QRCode.toString(value, { type: 'svg', errorCorrectionLevel: 'M', margin: 4 })
    if (active) qrCode.value = svg
  } catch {
    if (active) qrError.value = t('vpn_portal_qr_failed')
  }
})

async function copyConfig() {
  if (!clientConfig.value) return
  try {
    await writeText(clientConfig.value)
    copied.value = true
    showToast(t('config_copied'), 'success')
  } catch {
    error.value = t('vpn_portal_copy_failed')
  }
}
</script>

<template>
  <div class="ios-nav">
    <button type="button" class="ios-nav-back" @click="emit('back')">
      <svg viewBox="0 0 12 20" width="11" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2 L2 10 L10 18" /></svg>
      <span>{{ t('web.device_management.network') }}</span>
    </button>
    <div class="ios-nav-title">{{ t('vpn_portal_devices') }}</div>
    <button
      v-if="available && !props.readonly"
      type="button"
      class="ios-nav-action"
      :disabled="busy || clients.length >= 64 || adding"
      @click="startAdd"
    >
      {{ t('web.common.add') }}
    </button>
  </div>

  <div class="ios-scroll">
    <div v-if="loading" class="ios-empty">
      <div class="ios-spinner ios-spinner--blue" />
      <div class="ios-empty-text">{{ t('web.device_management.loading_network_status') }}</div>
    </div>

    <template v-else>
      <div v-if="error" class="ios-banner ios-banner--red ios-break">{{ error }}</div>
      <div v-if="loadError" class="ios-banner ios-banner--red ios-break">{{ loadError }}</div>

      <div v-if="!available" class="ios-banner ios-banner--gray">{{ t('vpn_portal_not_configured') }}</div>

      <template v-if="available">
        <IosGroup :title="`${t('vpn_portal_devices')} (${clients.length}/64)`">
          <div v-if="clients.length === 0 && !adding" class="ios-row">
            <span class="ios-row-label ios-muted ios-small">{{ t('vpn_portal_no_clients') }}</span>
          </div>
                      <div
              v-for="client in clients"
              :key="client.name"
              class="ios-item"
              :class="selectedClient?.name === client.name ? 'ios-item--selected' : ''"
              @click="selectClient(client.name)"
            >
              <div class="ios-flex" style="padding: 9px 14px">
                <span class="ios-strong ios-truncate ios-grow">{{ client.name }}</span>
                <span class="ios-pill" :class="statePillClass(client.state)">{{ t(stateKey(client.state)) }}</span>
                <span class="ios-small ios-muted ios-mono">{{ client.virtual_ip }}</span>
                <button
                  v-if="!props.readonly"
                  type="button"
                  class="ios-icon-btn ios-icon-btn--danger"
                  :disabled="busy"
                  :aria-label="t('vpn_portal_remove_client')"
                  @click.stop="removeDevice(client.name)"
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg>
                </button>
              </div>
              <div v-if="client.error" class="ios-small ios-red ios-break" style="padding: 0 14px 8px">{{ client.error }}</div>
            </div>
          </IosGroup>

        <!-- Add device form -->
        <template v-if="adding">
          <IosGroup :title="t('vpn_portal_add_client')">
            <div class="ios-row">
              <span class="ios-row-label">{{ t('vpn_portal_client_name') }}</span>
              <input
                v-model="name"
                class="ios-input ios-input--mono"
                :placeholder="defaultName"
                :disabled="busy"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
              />
            </div>
            <div v-if="!validName" class="ios-small ios-red" style="padding: 0 16px 10px">{{ t('vpn_portal_invalid_name') }}</div>
            <div class="ios-row">
              <span class="ios-row-label">{{ t('vpn_portal_client_address') }}</span>
              <input
                v-model="address"
                class="ios-input ios-input--mono"
                placeholder="10.126.126.10"
                :disabled="busy"
                autocomplete="off"
                inputmode="decimal"
              />
            </div>
            <div v-if="address && !validAddress" class="ios-small ios-red" style="padding: 0 16px 10px">{{ t('vpn_portal_invalid_address') }}</div>
            <button type="button" class="ios-row ios-row--button" @click="showAdvanced = !showAdvanced">
              <span class="ios-row-label ios-blue">{{ t('vpn_portal_advanced') }}</span>
              <span class="ios-chevron" :style="showAdvanced ? 'transform: rotate(45deg); margin-top: -4px' : ''" />
            </button>
            <template v-if="showAdvanced">
              <div class="ios-row">
                <span class="ios-row-label">{{ t('vpn_portal_client_prefix') }}</span>
                <input
                  v-model.number="prefix"
                  class="ios-input ios-input--mono ios-input--suffix"
                  type="number"
                  min="0"
                  max="30"
                  inputmode="numeric"
                  :disabled="busy"
                />
              </div>
              <template v-if="groupOptions.length">
                <div class="ios-small ios-muted" style="padding: 10px 16px 4px">{{ t('vpn_portal_client_groups') }}</div>
                <div class="ios-chips" style="padding-top: 2px">
                  <button
                    v-for="g in groupOptions"
                    :key="g"
                    type="button"
                    class="ios-chip"
                    :class="groups.includes(g) ? 'ios-chip--blue' : ''"
                    :disabled="busy"
                    @click="toggleGroup(g)"
                  >
                    {{ g }}
                  </button>
                </div>
              </template>
            </template>
          </IosGroup>
          <div class="ios-btn-wrap">
            <button type="button" class="ios-btn" :disabled="!canAdd" @click="saveDevice">
              <span v-if="busy" class="ios-spinner" />
              {{ t('vpn_portal_generate_config') }}
            </button>
            <button type="button" class="ios-btn ios-btn--gray" :disabled="busy" @click="cancelAdd">
              {{ t('web.common.cancel') }}
            </button>
          </div>
          <div class="ios-section-gap" />
        </template>

        <!-- Selected client config -->
        <template v-if="selectedClient && !adding">
          <IosGroup :title="`${t('vpn_portal_client_config')} · ${selectedClient.name}`">
            <div class="ios-row">
              <span class="ios-row-label">{{ t('vpn_portal_server_endpoint') }}</span>
              <span class="ios-row-value ios-row-value--mono">{{ endpoint || '-' }}</span>
            </div>
            <button type="button" class="ios-row ios-row--button" @click="customEndpointOpen = !customEndpointOpen">
              <span class="ios-row-label ios-blue">{{ t('vpn_portal_custom_endpoint') }}</span>
              <span class="ios-chevron" :style="customEndpointOpen ? 'transform: rotate(45deg); margin-top: -4px' : ''" />
            </button>
            <template v-if="customEndpointOpen || !automaticEndpoint">
              <div class="ios-row">
                <input
                  v-model="endpointOverride"
                  class="ios-input ios-input--left ios-input--mono"
                  :placeholder="automaticEndpoint || 'vpn.example.com:22022'"
                  autocomplete="off"
                  autocapitalize="off"
                  spellcheck="false"
                />
              </div>
            </template>
            <div v-if="!endpoint" class="ios-small ios-orange" style="padding: 0 16px 10px">{{ t('vpn_portal_endpoint_required') }}</div>
          </IosGroup>

          <template v-if="clientConfig">
            <IosGroup :title="t('vpn_portal_qr_alt')">
              <div style="padding: 12px 14px 10px">
                <!-- eslint-disable-next-line vue/no-v-html -->
                <div v-if="qrCode" class="ios-qr" v-html="qrCode" />
                <div v-else-if="qrError" class="ios-small ios-orange" style="text-align: center">{{ qrError }}</div>
                <div v-else class="ios-flex" style="justify-content: center; padding: 24px">
                  <div class="ios-spinner" />
                </div>
              </div>
              <button type="button" class="ios-row ios-row--button" @click="copyConfig">
                <span class="ios-row-label ios-blue">{{ copied ? t('config_copied') : t('vpn_portal_copy_client_config') }}</span>
              </button>
              <button type="button" class="ios-row ios-row--button" @click="showConfigText = !showConfigText">
                <span class="ios-row-label ios-blue">{{ showConfigText ? t('vpn_portal_hide_config') : t('vpn_portal_show_config') }}</span>
                <span class="ios-chevron" :style="showConfigText ? 'transform: rotate(45deg); margin-top: -4px' : ''" />
              </button>
            </IosGroup>
            <pre v-if="showConfigText" class="ios-code" style="margin-bottom: 24px">{{ clientConfig }}</pre>
          </template>
        </template>

        <div v-if="clients.length === 0 && !adding && !props.readonly" class="ios-btn-wrap" style="margin-top: 4px">
          <button type="button" class="ios-btn ios-btn--tinted" @click="startAdd">
            {{ t('vpn_portal_add_client') }}
          </button>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.ios-item + .ios-item {
  border-top: 0.5px solid var(--ios-sep);
}
.ios-item--selected {
  background: var(--ios-blue-tint);
}
</style>