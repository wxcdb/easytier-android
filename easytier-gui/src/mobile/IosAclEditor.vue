<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { NetworkTypes } from 'easytier-frontend-lib/core'
import IosGroup from './IosGroup.vue'
import IosSwitch from './IosSwitch.vue'
import IosSegmented from './IosSegmented.vue'
import IosChipsInput from './IosChipsInput.vue'
import { iosConfirm } from './dialog'

const props = defineProps<{
  disabled?: boolean
}>()

const acl = defineModel<NetworkTypes.Acl>({ required: true })
const { t } = useI18n()

const AclAction = NetworkTypes.AclAction
const AclChainType = NetworkTypes.AclChainType
const AclProtocol = NetworkTypes.AclProtocol

type PageName = 'list' | 'chain' | 'rule' | 'group'

const page = ref<PageName>('list')
const showAddChain = ref(false)
const chainIndex = ref(-1)
const ruleIndex = ref(-1)
const groupIndex = ref(-1)

const aclV1 = computed(() => NetworkTypes.ensureAclV1(acl.value))

const chains = computed(() => aclV1.value.chains)
const declares = computed(() => aclV1.value.group.declares)
const groupNames = computed(() => declares.value.map(g => g.group_name))

const chainTypeOptions = computed(() => [
  { label: t('acl.inbound'), value: AclChainType.Inbound },
  { label: t('acl.outbound'), value: AclChainType.Outbound },
  { label: t('acl.forward'), value: AclChainType.Forward },
])

const actionOptions = computed(() => [
  { label: t('acl.allow'), value: AclAction.Allow },
  { label: t('acl.drop'), value: AclAction.Drop },
])

const protocolOptions = computed(() => [
  { label: t('acl.any'), value: AclProtocol.Any },
  { label: 'TCP', value: AclProtocol.TCP },
  { label: 'UDP', value: AclProtocol.UDP },
  { label: 'ICMP', value: AclProtocol.ICMP },
  { label: 'ICMPv6', value: AclProtocol.ICMPv6 },
])

function chainTypeLabel(type: NetworkTypes.AclChainType | number | undefined): string {
  switch (type) {
    case AclChainType.Inbound: return t('acl.inbound')
    case AclChainType.Outbound: return t('acl.outbound')
    case AclChainType.Forward: return t('acl.forward')
    default: return String(type ?? '-')
  }
}

function actionLabel(action: NetworkTypes.AclAction | number | undefined): string {
  return action === AclAction.Drop ? t('acl.drop') : t('acl.allow')
}

function protocolLabel(proto: NetworkTypes.AclProtocol | number | undefined): string {
  switch (proto) {
    case AclProtocol.TCP: return 'TCP'
    case AclProtocol.UDP: return 'UDP'
    case AclProtocol.ICMP: return 'ICMP'
    case AclProtocol.ICMPv6: return 'ICMPv6'
    default: return t('acl.any')
  }
}

function ruleMatchSummary(rule: NetworkTypes.AclRule): string {
  const parts: string[] = [protocolLabel(rule.protocol)]
  const src = [...(rule.source_ips ?? []), ...(rule.source_groups ?? []).map(g => `@${g}`)]
  const dst = [...(rule.destination_ips ?? []), ...(rule.destination_groups ?? []).map(g => `@${g}`)]
  parts.push(`${src.length ? src.join(',') : '*'}`)
  if (rule.source_ports?.length) parts.push(`:${rule.source_ports.join(',')}`)
  parts.push(`→ ${dst.length ? dst.join(',') : '*'}`)
  if (rule.ports?.length) parts.push(`:${rule.ports.join(',')}`)
  return parts.join(' ')
}

function addChain(type: NetworkTypes.AclChainType) {
  if (props.disabled) return
  let defaultName = ''
  switch (type) {
    case AclChainType.Inbound: defaultName = 'Inbound'; break
    case AclChainType.Outbound: defaultName = 'Outbound'; break
    case AclChainType.Forward: defaultName = 'Forward'; break
  }
  aclV1.value.chains.push({
    name: defaultName,
    chain_type: type,
    description: '',
    enabled: true,
    rules: [],
    default_action: AclAction.Allow,
  })
  showAddChain.value = false
  chainIndex.value = aclV1.value.chains.length - 1
  page.value = 'chain'
}

async function deleteChain() {
  if (props.disabled) return
  const ok = await iosConfirm({
    title: t('acl.delete_chain_confirm'),
    confirmText: t('web.common.delete'),
    cancelText: t('web.common.cancel'),
    danger: true,
  })
  if (!ok) return
  aclV1.value.chains.splice(chainIndex.value, 1)
  chainIndex.value = -1
  page.value = 'list'
}

const currentChain = computed<NetworkTypes.AclChain | undefined>(() => chains.value[chainIndex.value])

function openChain(index: number) {
  chainIndex.value = index
  page.value = 'chain'
}

function chainRules(): NetworkTypes.AclRule[] {
  if (!currentChain.value) return []
  return NetworkTypes.ensureAclChain(currentChain.value).rules
}

function addRule() {
  if (props.disabled || !currentChain.value) return
  ruleIndex.value = -1
  draftRule.value = NetworkTypes.ensureAclRuleLists({
    name: '',
    description: '',
    priority: chainRules().length,
    enabled: true,
    protocol: AclProtocol.Any,
    ports: [],
    source_ips: [],
    destination_ips: [],
    source_ports: [],
    action: AclAction.Allow,
    rate_limit: 0,
    burst_limit: 0,
    stateful: false,
    source_groups: [],
    destination_groups: [],
  })
  page.value = 'rule'
}

function editRule(index: number) {
  const rule = chainRules()[index]
  if (!rule) return
  ruleIndex.value = index
  draftRule.value = NetworkTypes.ensureAclRuleLists(JSON.parse(JSON.stringify(rule)))
  page.value = 'rule'
}

function saveRule() {
  const rule = draftRule.value
  if (!rule || !currentChain.value) return
  const list = chainRules()
  NetworkTypes.ensureAclRuleLists(rule)
  if (ruleIndex.value === -1) list.push(rule)
  else list[ruleIndex.value] = rule
  list.sort((a, b) => (b.priority || 0) - (a.priority || 0))
  page.value = 'chain'
}

async function deleteRule(index: number) {
  if (props.disabled) return
  const ok = await iosConfirm({
    title: t('acl.rules'),
    message: t('acl.rule.name'),
    confirmText: t('web.common.delete'),
    cancelText: t('web.common.cancel'),
    danger: true,
  })
  if (!ok) return
  chainRules().splice(index, 1)
}

const draftRule = ref<NetworkTypes.AclRule>()

const showRulePorts = computed(() => {
  const proto = draftRule.value?.protocol
  return proto === AclProtocol.TCP || proto === AclProtocol.UDP || proto === AclProtocol.Any
})

function toggleRuleGroup(rule: NetworkTypes.AclRule, field: 'source_groups' | 'destination_groups', name: string) {
  const list = rule[field] ?? []
  rule[field] = list.includes(name) ? list.filter(v => v !== name) : [...list, name]
}

const draftGroup = ref<NetworkTypes.GroupIdentity>()
const oldGroupName = ref('')

function addGroup() {
  if (props.disabled) return
  groupIndex.value = -1
  oldGroupName.value = ''
  draftGroup.value = { group_name: '', group_secret: '' }
  page.value = 'group'
}

function editGroup(index: number) {
  const group = declares.value[index]
  if (!group) return
  groupIndex.value = index
  oldGroupName.value = group.group_name
  draftGroup.value = JSON.parse(JSON.stringify(group))
  page.value = 'group'
}

function saveGroup() {
  if (!draftGroup.value) return
  const newName = draftGroup.value.group_name.trim()
  draftGroup.value.group_name = newName
  if (groupIndex.value === -1) {
    aclV1.value.group.declares.push(draftGroup.value)
  } else {
    if (oldGroupName.value && oldGroupName.value !== newName) {
      aclV1.value.group.members = aclV1.value.group.members.map(m => m === oldGroupName.value ? newName : m)
      aclV1.value.chains.forEach((chain) => {
        chain.rules.forEach((rule) => {
          rule.source_groups = (rule.source_groups ?? []).map(g => g === oldGroupName.value ? newName : g)
          rule.destination_groups = (rule.destination_groups ?? []).map(g => g === oldGroupName.value ? newName : g)
        })
      })
    }
    aclV1.value.group.declares[groupIndex.value] = draftGroup.value
  }
  page.value = 'list'
}

async function deleteGroup(index: number) {
  if (props.disabled) return
  const ok = await iosConfirm({
    title: t('acl.group.declares'),
    message: declares.value[index]?.group_name ?? '',
    confirmText: t('web.common.delete'),
    cancelText: t('web.common.cancel'),
    danger: true,
  })
  if (!ok) return
  aclV1.value.group.declares.splice(index, 1)
}

function setMembers(next: string[]) {
  aclV1.value.group.members = next
}

function toggleMember(name: string) {
  if (props.disabled) return
  const list = aclV1.value.group.members ?? []
  setMembers(list.includes(name) ? list.filter(m => m !== name) : [...list, name])
}
</script>

<template>
  <!-- Root list -->
  <template v-if="page === 'list'">
    <IosGroup :title="t('acl.chains')">
      <button
        v-for="(chain, index) in chains"
        :key="index"
        type="button"
        class="ios-row ios-row--button ios-row--chevron"
        @click="openChain(index)"
      >
        <span class="ios-dot" :class="{ 'ios-dot--on': chain.enabled !== false }" />
        <span class="ios-row-label">
          {{ chain.name || `Chain ${index}` }}
          <small>{{ chainTypeLabel(chain.chain_type) }} · {{ (chain.rules ?? []).length }} {{ t('acl.rules') }} · {{ t('acl.default_action') }}: {{ actionLabel(chain.default_action) }}</small>
        </span>
        <span class="ios-chevron" />
      </button>
      <template v-if="!disabled">
        <div v-if="!showAddChain" class="ios-row ios-row--button ios-row--center" @click="showAddChain = true">
          <span class="ios-row-label">+ {{ t('acl.chains') }}</span>
        </div>
        <div v-else class="ios-row" style="flex-wrap: wrap; gap: 6px">
          <button type="button" class="ios-btn ios-btn--tinted ios-btn--small" style="flex: 1" @click="addChain(AclChainType.Inbound)">
            + {{ t('acl.inbound') }}
          </button>
          <button type="button" class="ios-btn ios-btn--tinted ios-btn--small" style="flex: 1" @click="addChain(AclChainType.Outbound)">
            + {{ t('acl.outbound') }}
          </button>
          <button type="button" class="ios-btn ios-btn--tinted ios-btn--small" style="flex: 1" @click="addChain(AclChainType.Forward)">
            + {{ t('acl.forward') }}
          </button>
          <button type="button" class="ios-btn ios-btn--gray ios-btn--small" @click="showAddChain = false">
            {{ t('web.common.cancel') }}
          </button>
        </div>
      </template>
    </IosGroup>

    <IosGroup :title="t('acl.groups')">
      <button
        v-for="(group, index) in declares"
        :key="index"
        type="button"
        class="ios-row ios-row--button ios-row--chevron"
        @click="editGroup(index)"
      >
        <span class="ios-row-label">
          {{ group.group_name || '-' }}
          <small>{{ t('acl.group.secret') }}: {{ group.group_secret ? '••••••' : '-' }}</small>
        </span>
        <span class="ios-chevron" />
      </button>
      <div v-if="!disabled" class="ios-row ios-row--button ios-row--center" @click="addGroup">
        <span class="ios-row-label">+ {{ t('acl.group.declares') }}</span>
      </div>
      <template v-if="groupNames.length">
        <div class="ios-row" style="padding-bottom: 4px">
          <span class="ios-row-label ios-small ios-muted">{{ t('acl.group.members') }}</span>
        </div>
        <div class="ios-chips" style="padding-top: 0">
          <button
            v-for="name in groupNames"
            :key="name"
            type="button"
            class="ios-chip"
            :class="aclV1.group.members?.includes(name) ? 'ios-chip--blue' : ''"
            :disabled="disabled"
            @click="toggleMember(name)"
          >
            {{ name }}
          </button>
        </div>
      </template>
    </IosGroup>
  </template>

  <!-- Chain editor -->
  <template v-else-if="page === 'chain' && currentChain">
    <div class="ios-nav ios-nav--plain" style="padding-left: 0; padding-right: 0">
      <button type="button" class="ios-nav-back" @click="page = 'list'">
        <svg viewBox="0 0 12 20" width="11" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2 L2 10 L10 18" /></svg>
        <span>{{ t('acl.chains') }}</span>
      </button>
      <div class="ios-nav-title">{{ t('acl.rules') }}</div>
    </div>
    <IosGroup :title="t('ios.chain_info')">
      <div class="ios-row">
        <span class="ios-row-label">{{ t('acl.chain.name') }}</span>
        <input v-model="currentChain.name" class="ios-input" :disabled="disabled" autocapitalize="off" autocomplete="off">
      </div>
      <div class="ios-row">
        <span class="ios-row-label">{{ t('acl.rule.description') }}</span>
        <input v-model="currentChain.description" class="ios-input" :disabled="disabled">
      </div>
      <div class="ios-row">
        <span class="ios-row-label">{{ t('acl.rule.enabled') }}</span>
        <IosSwitch :model-value="currentChain.enabled !== false" :disabled="disabled" @update:model-value="currentChain.enabled = $event" />
      </div>
      <div class="ios-row" style="flex-wrap: wrap">
        <span class="ios-row-label" style="flex-basis: 100%">{{ t('acl.chain.type') }}</span>
        <div style="flex: 1">
          <IosSegmented
            :model-value="currentChain.chain_type ?? AclChainType.Inbound"
            :options="chainTypeOptions"
            :disabled="disabled"
            @update:model-value="currentChain.chain_type = $event as any"
          />
        </div>
      </div>
      <div class="ios-row" style="flex-wrap: wrap">
        <span class="ios-row-label" style="flex-basis: 100%">{{ t('acl.default_action') }}</span>
        <div style="flex: 1">
          <IosSegmented
            :model-value="currentChain.default_action ?? AclAction.Allow"
            :options="actionOptions"
            :disabled="disabled"
            @update:model-value="currentChain.default_action = $event as any"
          />
        </div>
      </div>
    </IosGroup>

    <IosGroup :title="`${t('acl.rules')} (${chainRules().length})`">
      <div v-for="(rule, index) in chainRules()" :key="index" class="ios-row ios-row--button" @click="editRule(index)">
        <span class="ios-dot" :class="rule.enabled ? 'ios-dot--on' : ''" />
        <span class="ios-row-label">
          {{ rule.name || `${t('acl.rules')} ${index + 1}` }}
          <small class="ios-mono">{{ ruleMatchSummary(rule) }}</small>
        </span>
        <span class="ios-pill" :class="rule.action === AclAction.Drop ? 'ios-pill--red' : 'ios-pill--green'">
          {{ actionLabel(rule.action) }}
        </span>
        <button v-if="!disabled" type="button" class="ios-icon-btn ios-icon-btn--danger" style="margin-left: 2px" @click.stop="deleteRule(index)">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 7h14M10 11v6M14 11v6M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M9 7V4.6A1.6 1.6 0 0 1 10.6 3h2.8A1.6 1.6 0 0 1 15 4.6V7"/></svg>
        </button>
      </div>
      <div v-if="!disabled" class="ios-row ios-row--button ios-row--center" @click="addRule">
        <span class="ios-row-label">+ {{ t('acl.add_rule') }}</span>
      </div>
    </IosGroup>

    <IosGroup v-if="!disabled" :title="t('web.network_detail.danger_zone')">
      <div class="ios-row ios-row--button ios-row--center ios-row--danger" @click="deleteChain">
        <span class="ios-row-label">{{ t('acl.chains') }} · {{ t('web.common.delete') }}</span>
      </div>
    </IosGroup>
  </template>

  <!-- Rule editor -->
  <template v-else-if="page === 'rule' && draftRule">
    <div class="ios-nav ios-nav--plain" style="padding-left: 0; padding-right: 0">
      <button type="button" class="ios-nav-back" @click="page = 'chain'">
        <svg viewBox="0 0 12 20" width="11" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2 L2 10 L10 18" /></svg>
        <span>{{ t('acl.chain.name') }}</span>
      </button>
      <div class="ios-nav-title">{{ t('acl.edit_rule') }}</div>
      <button v-if="!disabled" type="button" class="ios-nav-action" style="font-weight: 600" @click="saveRule">{{ t('web.common.save') }}</button>
    </div>

    <IosGroup :title="t('ios.rule_info')">
      <div class="ios-row">
        <span class="ios-row-label">{{ t('acl.rule.name') }}</span>
        <input v-model="draftRule.name" class="ios-input" :disabled="disabled" autocapitalize="off" autocomplete="off">
      </div>
      <div class="ios-row">
        <span class="ios-row-label">{{ t('acl.rule.enabled') }}</span>
        <IosSwitch v-model="draftRule.enabled" :disabled="disabled" />
      </div>
      <div class="ios-row">
        <span class="ios-row-label">{{ t('acl.rule.description') }}</span>
        <input v-model="draftRule.description" class="ios-input" :disabled="disabled">
      </div>
      <div class="ios-row" style="flex-wrap: wrap">
        <span class="ios-row-label" style="flex-basis: 100%">{{ t('acl.rule.action') }}</span>
        <div style="flex: 1">
          <IosSegmented
            :model-value="draftRule.action"
            :options="actionOptions"
            :disabled="disabled"
            @update:model-value="draftRule.action = $event as any"
          />
        </div>
      </div>
      <div class="ios-row" style="flex-wrap: wrap">
        <span class="ios-row-label" style="flex-basis: 100%">{{ t('acl.rule.protocol') }}</span>
        <div style="flex: 1">
          <IosSegmented
            :model-value="draftRule.protocol"
            :options="protocolOptions"
            :disabled="disabled"
            @update:model-value="draftRule.protocol = $event as any"
          />
        </div>
      </div>
    </IosGroup>

    <IosGroup :title="t('acl.match')">
      <div class="ios-row ios-row--indent" style="padding-top: 8px; padding-bottom: 2px">
        <span class="ios-row-label ios-small ios-muted">{{ t('acl.rule.src_ips') }}</span>
      </div>
      <IosChipsInput
        :model-value="draftRule.source_ips ?? []"
        placeholder="10.126.126.0/24"
        :disabled="disabled"
        @update:model-value="draftRule.source_ips = $event"
      />
      <div class="ios-row" style="padding-top: 8px; padding-bottom: 2px">
        <span class="ios-row-label ios-small ios-muted">{{ t('acl.rule.dst_ips') }}</span>
      </div>
      <IosChipsInput
        :model-value="draftRule.destination_ips ?? []"
        placeholder="10.126.126.2/32"
        :disabled="disabled"
        @update:model-value="draftRule.destination_ips = $event"
      />
      <template v-if="showRulePorts">
        <div class="ios-row" style="padding-top: 8px; padding-bottom: 2px">
          <span class="ios-row-label ios-small ios-muted">{{ t('acl.rule.src_ports') }}</span>
        </div>
        <IosChipsInput
          :model-value="draftRule.source_ports ?? []"
          placeholder="e.g. 80, 1000-2000"
          :disabled="disabled"
          @update:model-value="draftRule.source_ports = $event"
        />
        <div class="ios-row" style="padding-top: 8px; padding-bottom: 2px">
          <span class="ios-row-label ios-small ios-muted">{{ t('acl.rule.dst_ports') }}</span>
        </div>
        <IosChipsInput
          :model-value="draftRule.ports ?? []"
          placeholder="e.g. 80, 1000-2000"
          :disabled="disabled"
          @update:model-value="draftRule.ports = $event"
        />
      </template>
    </IosGroup>

    <IosGroup :title="t('advanced_settings')">
      <div class="ios-row">
        <span class="ios-row-label">{{ t('acl.rule.stateful') }}</span>
        <IosSwitch v-model="draftRule.stateful" :disabled="disabled" />
      </div>
      <div class="ios-row">
        <span class="ios-row-label">{{ t('acl.rule.rate_limit') }}</span>
        <input
          class="ios-input"
          inputmode="numeric"
          placeholder="0"
          :value="draftRule.rate_limit ?? 0"
          :disabled="disabled"
          @input="draftRule.rate_limit = Math.max(0, Number(($event.target as HTMLInputElement).value.replace(/[^0-9]/g, '')) || 0)"
        >
      </div>
      <div class="ios-row">
        <span class="ios-row-label">{{ t('acl.rule.burst_limit') }}</span>
        <input
          class="ios-input"
          inputmode="numeric"
          placeholder="0"
          :value="draftRule.burst_limit ?? 0"
          :disabled="disabled"
          @input="draftRule.burst_limit = Math.max(0, Number(($event.target as HTMLInputElement).value.replace(/[^0-9]/g, '')) || 0)"
        >
      </div>
      <template v-if="groupNames.length">
        <div class="ios-row" style="padding-bottom: 2px">
          <span class="ios-row-label ios-small ios-muted">{{ t('acl.rule.src_groups') }}</span>
        </div>
        <div class="ios-chips" style="padding-top: 2px">
          <button
            v-for="name in groupNames"
            :key="`s-${name}`"
            type="button"
            class="ios-chip"
            :class="(draftRule.source_groups ?? []).includes(name) ? 'ios-chip--blue' : ''"
            :disabled="disabled"
            @click="toggleRuleGroup(draftRule, 'source_groups', name)"
          >
            {{ name }}
          </button>
        </div>
        <div class="ios-row" style="padding-bottom: 2px">
          <span class="ios-row-label ios-small ios-muted">{{ t('acl.rule.dst_groups') }}</span>
        </div>
        <div class="ios-chips" style="padding-top: 2px">
          <button
            v-for="name in groupNames"
            :key="`d-${name}`"
            type="button"
            class="ios-chip"
            :class="(draftRule.destination_groups ?? []).includes(name) ? 'ios-chip--blue' : ''"
            :disabled="disabled"
            @click="toggleRuleGroup(draftRule, 'destination_groups', name)"
          >
            {{ name }}
          </button>
        </div>
      </template>
    </IosGroup>
  </template>

  <!-- Group editor -->
  <template v-else-if="page === 'group' && draftGroup">
    <div class="ios-nav ios-nav--plain" style="padding-left: 0; padding-right: 0">
      <button type="button" class="ios-nav-back" @click="page = 'list'">
        <svg viewBox="0 0 12 20" width="11" height="19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2 L2 10 L10 18" /></svg>
        <span>{{ t('acl.groups') }}</span>
      </button>
      <div class="ios-nav-title">{{ t('acl.groups') }}</div>
      <button v-if="!disabled" type="button" class="ios-nav-action" style="font-weight: 600" @click="saveGroup">{{ t('web.common.save') }}</button>
    </div>
    <IosGroup :title="t('ios.acl_group')">
      <div class="ios-row">
        <span class="ios-row-label">{{ t('acl.group.name') }}</span>
        <input v-model="draftGroup.group_name" class="ios-input" :disabled="disabled" autocapitalize="off" autocomplete="off">
      </div>
      <div class="ios-row">
        <span class="ios-row-label">{{ t('acl.group.secret') }}</span>
        <input v-model="draftGroup.group_secret" class="ios-input ios-input--mono" :disabled="disabled" autocapitalize="off" autocomplete="off">
      </div>
    </IosGroup>
    <IosGroup v-if="groupIndex >= 0 && !disabled" :title="t('web.network_detail.danger_zone')">
      <div class="ios-row ios-row--button ios-row--center ios-row--danger" @click="deleteGroup(groupIndex); page = 'list'">
        <span class="ios-row-label">{{ t('web.common.delete') }}</span>
      </div>
    </IosGroup>
  </template>
</template>