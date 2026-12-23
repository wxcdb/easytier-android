import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { I18nUtils } from 'easytier-frontend-lib/core'
import IosApp from '~/mobile/IosApp.vue'
import { initAppearance } from '~/mobile/appearance'
import { installAndroidBack } from '~/mobile/back'
import '~/mobile/ios.css'

if (import.meta.env.PROD) {
  document.addEventListener('keydown', (event) => {
    if (
      event.key === 'F5'
      || (event.ctrlKey && event.key === 'r')
      || (event.metaKey && event.key === 'r')
    ) {
      event.preventDefault()
    }
  })

  document.addEventListener('contextmenu', (event) => {
    event.preventDefault()
  })
}

function installKeyboardVisibility() {
  let scrollTimer = 0
  const isField = (target: EventTarget | null): target is HTMLElement => {
    if (!(target instanceof HTMLElement)) return false
    return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT'
  }
  const revealField = (el: HTMLElement) => {
    if (document.activeElement !== el) return
    const kb = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--kb')) || 0
    const scroller = el.closest('.ios-sheet-body, .ios-scroll') as HTMLElement | null
    const viewport = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight - kb }
    const rect = el.getBoundingClientRect()
    const margin = 12
    if (rect.bottom > viewport.bottom - margin || rect.top < viewport.top + margin) {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
    }
  }
  document.addEventListener('focusin', (event) => {
    if (!isField(event.target)) return
    const el = event.target
    window.clearTimeout(scrollTimer)
    window.setTimeout(() => revealField(el), 180)
    window.setTimeout(() => revealField(el), 460)
    scrollTimer = window.setTimeout(() => revealField(el), 720)
  })
}

async function mainAndroid() {
  const extraMessages: Record<string, Record<string, any>> = {
    en: {
      enable_udp_fec: 'Enable UDP FEC',
      enable_udp_fec_help: 'Enable forward error correction on UDP connections so lost packets can be recovered quickly.',
      enable_udp_fec_kcp: 'UDP FEC for KCP',
      enable_udp_fec_kcp_help: 'Apply forward error correction to KCP-over-UDP traffic.',
      enable_udp_fec_quic: 'UDP FEC for QUIC',
      enable_udp_fec_quic_help: 'Apply forward error correction to QUIC-over-UDP traffic.',
      vpn_portal_hide_config: 'Hide config text',
      ios: {
        service_running: 'Core service running',
        service_stopped: 'Core service stopped',
        host_wireguard: 'Hostname & WireGuard',
        tunnel_routing: 'Tunnel & Routing',
        chain_info: 'Chain Info',
        rule_info: 'Rule Info',
        acl_group: 'ACL Group',
        traffic_empty: 'No traffic data yet',
        config_server_hint: 'Full URL only, e.g. udp://127.0.0.1:22020/username or wss://server/username. The last path segment is the token; leave empty to stay offline.',
        config_server_placeholder: 'udp://127.0.0.1:22020/admin',
        appearance: 'Appearance',
        theme: 'Theme',
        theme_system: 'System',
        theme_light: 'Light',
        theme_dark: 'Dark',
        font_size: 'Text Size',
        font_small: 'Small',
        font_standard: 'Standard',
        font_large: 'Large',
        forward: 'Forward',
        forward_off: 'Off',
        forward_on: 'On',
        forward_edit: 'Edit forwarding settings',
        forward_no_network: 'No networks yet. Create and run one on the Networks tab first.',
        forward_go: 'Go to Networks',
        forward_count: '{n} active',
        forward_loading: 'Loading…',
        forward_overview: 'Channel overview',
        forward_enabled: 'Enabled',
        forward_sub_label: 'Proxy CIDRs',
        forward_port_label: 'Port forwarding',
        forward_exit_label: 'Enable exit node',
        forward_exit_short: 'Exit node',
        forward_exit_list_label: 'Exit nodes',
        forward_unconfigured: 'Not configured',
        forward_sub_none: 'No subnets · Not configured',
        forward_sub_on: '{n} subnets · Enabled',
        forward_port_none: '0 rules',
        forward_port_on: '{n} rules · Enabled',
        forward_exit_sub: 'Exit list · {v}',
        forward_disable_sub_title: 'Turn off proxy CIDRs?',
        forward_disable_sub_msg: 'This clears all configured proxy CIDR entries.',
        forward_disable_port_title: 'Turn off port forwarding?',
        forward_disable_port_msg: 'This clears all configured port forwarding rules.',
        forward_readonly: 'This network config is read-only.',
        direct: 'Direct',
        peer_path: 'Path',
        peer_traffic: 'Tx / Rx',
        core_version: 'Core',
        transport: 'Transport',
        mesh_devices: 'Devices in mesh',
        hero_local_ip: 'Local virtual IP',
        hero_relay: 'via relay',
        hero_waiting: 'Waiting for peers',
        hero_traffic: 'Live traffic',
        hero_down: 'Download',
        hero_up: 'Upload',
        saved_applied: 'Saved and applied',
        pf_dst_required: 'Destination address is required',
      },
    },
    cn: {
      enable_udp_fec: '启用 UDP FEC',
      enable_udp_fec_help: '为 UDP 连接启用前向纠错（FEC），丢包时可快速恢复数据。',
      enable_udp_fec_kcp: '为 KCP 启用 UDP FEC',
      enable_udp_fec_kcp_help: '对基于 UDP 的 KCP 流量启用前向纠错。',
      enable_udp_fec_quic: '为 QUIC 启用 UDP FEC',
      enable_udp_fec_quic_help: '对基于 UDP 的 QUIC 流量启用前向纠错。',
      vpn_portal_hide_config: '隐藏配置文本',
      ios: {
        service_running: '核心服务运行中',
        service_stopped: '核心服务未运行',
        host_wireguard: '主机名与 WireGuard',
        tunnel_routing: '隧道与路由',
        chain_info: '规则链信息',
        rule_info: '规则信息',
        acl_group: 'ACL 分组',
        traffic_empty: '暂无流量数据',
        config_server_hint: '需填写完整地址，例如 udp://127.0.0.1:22020/用户名 或 wss://服务器地址/用户名，路径最后一段即 token；留空则不上报配置服务器。',
        config_server_placeholder: 'udp://127.0.0.1:22020/admin',
        appearance: '外观',
        theme: '主题',
        theme_system: '跟随系统',
        theme_light: '浅色',
        theme_dark: '深色',
        font_size: '字号',
        font_small: '小',
        font_standard: '标准',
        font_large: '大',
        forward: '转发',
        forward_off: '未开启',
        forward_on: '已开启',
        forward_edit: '编辑转发设置',
        forward_no_network: '还没有网络，先在「网络」页创建并运行。',
        forward_go: '前往网络',
        forward_count: '{n} 条',
        forward_loading: '加载中…',
        forward_overview: '通道总览',
        forward_enabled: '已开启',
        forward_sub_label: '子网代理CIDR',
        forward_port_label: '端口转发',
        forward_exit_label: '启用出口节点',
        forward_exit_short: '出口节点',
        forward_exit_list_label: '出口节点列表',
        forward_unconfigured: '未配置',
        forward_sub_none: '0 个网段 · 未配置',
        forward_sub_on: '{n} 个网段 · 已启用',
        forward_port_none: '0 条规则',
        forward_port_on: '{n} 条规则 · 已启用',
        forward_exit_sub: '出口列表 · {v}',
        forward_disable_sub_title: '关闭子网代理？',
        forward_disable_sub_msg: '将清空已配置的所有 CIDR 网段。',
        forward_disable_port_title: '关闭端口转发？',
        forward_disable_port_msg: '将清空已配置的所有端口转发规则。',
        forward_readonly: '该网络配置为只读，无法修改。',
        direct: '直连',
        peer_path: '路径',
        peer_traffic: '收发',
        core_version: '核心版本',
        transport: '传输协议',
        mesh_devices: '网格里的设备',
        hero_local_ip: '本机虚拟 IP',
        hero_relay: '经中继',
        hero_waiting: '等待节点加入',
        hero_traffic: '实时流量',
        hero_down: '下行',
        hero_up: '上行',
        saved_applied: '已保存并生效',
        pf_dst_required: '请填写目标地址',
      },
    },
  }
  // Load both locales first so `setLocaleMessage` cannot overwrite the merged
  // extra strings later when the user switches language in Settings.
  await I18nUtils.loadLanguageAsync('en')
  await I18nUtils.loadLanguageAsync('cn')
  for (const [lang, messages] of Object.entries(extraMessages))
    I18nUtils.i18n.global.mergeLocaleMessage(lang, messages)
  await I18nUtils.loadLanguageAsync(localStorage.getItem('lang') === 'cn' ? 'cn' : 'en')
  document.documentElement.classList.add('ios-platform')
  initAppearance()
  installAndroidBack()
  installKeyboardVisibility()

  const app = createApp(IosApp)
  app.use(createPinia())
  app.use(I18nUtils.i18n)
  app.mount('#app')
}

mainAndroid()