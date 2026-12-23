import { reactive } from 'vue'

interface DialogState {
  visible: boolean
  title: string
  message: string
  confirmText: string
  cancelText: string
  danger: boolean
  _resolve?: ((value: boolean) => void) | undefined
}

export const iosDialogState = reactive<DialogState>({
  visible: false,
  title: '',
  message: '',
  confirmText: 'OK',
  cancelText: '',
  danger: false,
  _resolve: undefined,
})

function openDialog(options: {
  title: string
  message?: string
  confirmText: string
  cancelText?: string
  danger?: boolean
}): Promise<boolean> {
  if (iosDialogState._resolve) {
    iosDialogState._resolve(false)
  }
  iosDialogState.title = options.title
  iosDialogState.message = options.message ?? ''
  iosDialogState.confirmText = options.confirmText
  iosDialogState.cancelText = options.cancelText ?? ''
  iosDialogState.danger = options.danger ?? false
  iosDialogState.visible = true
  return new Promise<boolean>((resolve) => {
    iosDialogState._resolve = resolve
  })
}

export function settleDialog(value: boolean) {
  iosDialogState.visible = false
  const resolve = iosDialogState._resolve
  iosDialogState._resolve = undefined
  resolve?.(value)
}

export function iosAlert(options: { title: string, message?: string, confirmText?: string }): Promise<void> {
  return openDialog({
    title: options.title,
    message: options.message,
    confirmText: options.confirmText ?? 'OK',
  }).then(() => undefined)
}

export function iosConfirm(options: {
  title: string
  message?: string
  confirmText: string
  cancelText: string
  danger?: boolean
}): Promise<boolean> {
  return openDialog(options)
}