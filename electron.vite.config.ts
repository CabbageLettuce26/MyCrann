import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import type { Plugin } from 'vite'

/** Only in built versions: the dev server needs inline scripts for live reload. */
const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: media:"
      },
      injectTo: 'head-prepend'
    }
  ]
}

export default defineConfig({
  main: {
    build: { rollupOptions: { input: { main: resolve('electron/main.ts') } } }
  },
  preload: {
    build: {
      rollupOptions: {
        input: { preload: resolve('electron/preload.ts') },
        // Sandboxed preload scripts must be CommonJS.
        output: { format: 'cjs', entryFileNames: '[name].cjs' }
      }
    }
  },
  renderer: {
    root: 'src',
    build: { rollupOptions: { input: resolve('src/index.html') } },
    plugins: [react(), tailwindcss(), contentSecurityPolicy]
  }
})
