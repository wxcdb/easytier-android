export type ThemePref = 'system' | 'light' | 'dark'
export type FontPref = 'small' | 'standard' | 'large'

const THEME_KEY = 'ios_theme_pref'
const FONT_KEY = 'ios_font_pref'

function darkMedia(): MediaQueryList {
  return window.matchMedia('(prefers-color-scheme: dark)')
}

export function loadThemePref(): ThemePref {
  const v = localStorage.getItem(THEME_KEY)
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'
}

export function loadFontPref(): FontPref {
  const v = localStorage.getItem(FONT_KEY)
  return v === 'small' || v === 'large' || v === 'standard' ? v : 'standard'
}

export function resolvedDark(pref: ThemePref): boolean {
  return pref === 'dark' || (pref === 'system' && darkMedia().matches)
}

export function applyThemePref(pref: ThemePref): void {
  localStorage.setItem(THEME_KEY, pref)
  const root = document.documentElement
  root.dataset.themePref = pref
  root.dataset.theme = resolvedDark(pref) ? 'dark' : 'light'
}

export function applyFontPref(pref: FontPref): void {
  localStorage.setItem(FONT_KEY, pref)
  document.documentElement.dataset.font = pref
}

let watching = false

export function initAppearance(): void {
  applyThemePref(loadThemePref())
  applyFontPref(loadFontPref())
  if (watching) return
  watching = true
  const mq = darkMedia()
  const onChange = () => {
    if (loadThemePref() === 'system') applyThemePref('system')
  }
  if (mq.addEventListener) mq.addEventListener('change', onChange)
  else if (mq.addListener) mq.addListener(onChange)
}