import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, mergeConfig } from 'vite'
import baseConfig from './vite.config'

// Build entry containing only the Android (iOS-style) UI. This keeps desktop-only
// dependencies (PrimeVue theme, full frontend-lib, router pages) out of the APK.
export default defineConfig(async (env) => {
  const base = typeof baseConfig === 'function' ? await baseConfig(env) : baseConfig
  return mergeConfig(base, {
    plugins: [
      {
        name: 'android-html-rename',
        apply: 'build',
        closeBundle() {
          const dist = path.resolve(__dirname, 'dist')
          const from = path.join(dist, 'index.android.html')
          const to = path.join(dist, 'index.html')
          if (fs.existsSync(from)) {
            fs.rmSync(to, { force: true })
            fs.renameSync(from, to)
          }
          // Remove sourcemap leftovers if any
          for (const name of ['index.html']) {
            const p = path.join(dist, name)
            if (!fs.existsSync(p)) {
              throw new Error(`Android build did not produce ${name}`)
            }
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        input: path.resolve(__dirname, 'index.android.html'),
      },
    },
  })
})