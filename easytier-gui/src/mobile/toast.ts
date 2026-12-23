import { reactive } from 'vue'

export type IosToastKind = 'info' | 'success' | 'error' | 'warn'

export interface IosToastItem {
  id: number
  text: string
  kind: IosToastKind
}

export const iosToasts = reactive<IosToastItem[]>([])

let toastSeq = 0

export function showToast(text: string, kind: IosToastKind = 'info', duration = 2800) {
  const message = String(text ?? '').trim()
  if (!message) return
  const item: IosToastItem = { id: ++toastSeq, text: message, kind }
  iosToasts.push(item)
  while (iosToasts.length > 3) iosToasts.shift()
  window.setTimeout(() => {
    const idx = iosToasts.findIndex(t => t.id === item.id)
    if (idx >= 0) iosToasts.splice(idx, 1)
  }, duration)
}