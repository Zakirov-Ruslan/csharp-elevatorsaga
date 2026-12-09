import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { wasmBundle } from './scripts/wasmBundlePlugin'

// The .NET publish output is copied to src/web/wasm/_framework by scripts/build-wasm.mjs and
// served at /_framework by the wasmBundle plugin (dev: streamed, build: copied to dist).
export default defineConfig({
  // GitHub Pages serves a project site from /<repo>/, so the deploy workflow sets BASE_PATH.
  // Locally the variable is unset and the site stays at the origin root.
  base: process.env.BASE_PATH ?? '/',
  plugins: [react(), wasmBundle('wasm/_framework')],
  worker: {
    format: 'es',
  },
  server: {
    port: 5173,
    fs: { strict: false },
  },
  build: {
    target: 'es2022',
  },
  optimizeDeps: {
    exclude: ['monaco-editor'],
  },
})
