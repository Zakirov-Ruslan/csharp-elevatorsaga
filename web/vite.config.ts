import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { wasmBundle } from './scripts/wasmBundlePlugin'

// The .NET publish output is copied to web/wasm/_framework by scripts/build-wasm.mjs and
// served at /_framework by the wasmBundle plugin (dev: streamed, build: copied to dist).
export default defineConfig({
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
