// Lightweight, UI-free entry for the Android (iOS-style) client.
// It only bundles i18n resources, protocol types, RPC client and helpers,
// without pulling in PrimeVue, Chart.js or any desktop component.
export { default as I18nUtils } from './modules/i18n'
export * as NetworkTypes from './types/network'
export * as Api from './modules/api'
export * as Utils from './modules/utils'
export * as StatusDisplay from './modules/statusDisplay'
export * as VpnPortal from './modules/vpnPortal'
export { default as QRCode } from 'qrcode'
export { v4 as uuidv4 } from 'uuid'