import { createRouter, createWebHistory } from 'vue-router/auto'
import { routes } from 'vue-router/auto-routes'
import { type } from '@tauri-apps/plugin-os'
import App from '~/App.vue'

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

async function mainAndroid() {
  const { I18nUtils } = await import('easytier-frontend-lib/core')
  await I18nUtils.loadLanguageAsync(localStorage.getItem('lang') || 'en')
  document.documentElement.classList.add('ios-platform')
  await import('~/mobile/ios.css')

  const app = createApp(App)
  app.use(createPinia())
  app.use(I18nUtils.i18n)
  app.mount('#app')
}

async function mainDesktop() {
  const Aura = (await import('@primeuix/themes/aura')).default
  const PrimeVue = (await import('primevue/config')).default
  const { ConfirmationService, DialogService, ToastService } = await import('primevue')
  const lib = await import('easytier-frontend-lib')
  const EasyTierFrontendLib = lib.default
  const { I18nUtils } = lib
  await import('easytier-frontend-lib/style.css')
  await import('~/styles.css')

  await I18nUtils.loadLanguageAsync(localStorage.getItem('lang') || 'en')

  const app = createApp(App)
  const router = createRouter({
    history: createWebHistory(),
    routes,
  })

  app.use(router)
  app.use(createPinia())
  app.use(EasyTierFrontendLib)
  app.use(PrimeVue, {
    theme: {
      preset: Aura,
      options: {
        prefix: 'p',
        darkModeSelector: 'system',
        cssLayer: {
          name: 'primevue',
          order: 'tailwind-base, primevue, tailwind-utilities',
        },
      },
    },
  })
  app.use(ToastService)
  app.use(DialogService)
  app.use(ConfirmationService)
  app.mount('#app')
}

async function main() {
  if (type() === 'android') {
    await mainAndroid()
  } else {
    await mainDesktop()
  }
}

main()