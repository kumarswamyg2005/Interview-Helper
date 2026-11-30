import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import { rendererCsp } from './src/shared/csp'

export default defineConfig(({ command }) => ({
  main: {},
  preload: {},
  renderer: {
    plugins: [command === 'build' && react(), tailwind(), {
      name: 'packaged-renderer-csp',
      apply: 'build',
      transformIndexHtml: () => [{
        tag: 'meta',
        attrs: {
          'http-equiv': 'Content-Security-Policy',
          content: rendererCsp(false),
        },
        injectTo: 'head-prepend',
      }],
    }],
    server: { host: 'localhost' },
  },
}))
