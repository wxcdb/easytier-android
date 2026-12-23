import { iosDialogState, settleDialog } from './dialog'
import { iosSheetState, settleActionSheet } from './sheet'

type BackHandler = () => boolean

const handlers: BackHandler[] = []

export function registerBackHandler(handler: BackHandler): () => void {
  handlers.push(handler)
  return () => {
    const index = handlers.indexOf(handler)
    if (index >= 0) handlers.splice(index, 1)
  }
}

export function installAndroidBack(): void {
  const w = window as unknown as { __etBack?: () => boolean }
  w.__etBack = () => {
    if (iosSheetState.visible) {
      settleActionSheet(null)
      return true
    }
    if (iosDialogState.visible) {
      settleDialog(false)
      return true
    }
    for (let i = handlers.length - 1; i >= 0; i--) {
      try {
        if (handlers[i]()) return true
      } catch (e) {
        console.debug('back handler failed', e)
      }
    }
    return false
  }
}