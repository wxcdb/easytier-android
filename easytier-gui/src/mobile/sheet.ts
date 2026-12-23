import { reactive } from 'vue'

export interface ActionSheetOption {
  label: string
  value: string
}

interface ActionSheetState {
  visible: boolean
  title: string
  options: ActionSheetOption[]
  value: string
  _resolve?: ((value: string | null) => void) | undefined
}

export const iosSheetState = reactive<ActionSheetState>({
  visible: false,
  title: '',
  options: [],
  value: '',
  _resolve: undefined,
})

export function iosActionSheet(options: {
  title?: string
  options: ActionSheetOption[]
  value?: string
}): Promise<string | null> {
  if (iosSheetState._resolve) {
    iosSheetState._resolve(null)
  }
  iosSheetState.title = options.title ?? ''
  iosSheetState.options = options.options
  iosSheetState.value = options.value ?? ''
  iosSheetState.visible = true
  return new Promise<string | null>((resolve) => {
    iosSheetState._resolve = resolve
  })
}

export function settleActionSheet(value: string | null) {
  iosSheetState.visible = false
  const resolve = iosSheetState._resolve
  iosSheetState._resolve = undefined
  resolve?.(value)
}