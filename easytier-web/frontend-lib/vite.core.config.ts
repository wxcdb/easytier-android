import { resolve } from 'path'
import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'
import ViteYaml from '@modyfi/vite-plugin-yaml'

// UI-free "core" entry used by the mobile client.
export default defineConfig({
  plugins: [dts({
    tsconfigPath: './tsconfig.app.json',
    include: ['src/core.ts', 'src/modules/**', 'src/types/**', 'src/generated/**'],
  }), ViteYaml()],
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: resolve(__dirname, 'src/core.ts'),
      formats: ['es'],
      fileName: () => 'core.js',
    },
    rollupOptions: {
      external: ['vue'],
    },
  },
})