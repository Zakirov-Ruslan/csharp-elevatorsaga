import type { Plugin, ViteDevServer } from 'vite'
import { cpSync, createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve } from 'node:path'

const MIME_TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.dat': 'application/octet-stream',
  '.dll': 'application/octet-stream',
  '.pdb': 'application/octet-stream',
  '.webcil': 'application/octet-stream',
  '.br': 'application/octet-stream',
  '.gz': 'application/octet-stream',
}

/**
 * Serves the published .NET WebAssembly bundle at /_framework.
 *
 * It deliberately lives outside `public/`: Vite refuses to resolve dynamic imports of
 * public files, and the worker imports dotnet.js at runtime. In dev the files are streamed
 * from disk, on build they are copied next to the site root.
 */
export function wasmBundle(sourceDir: string, urlPath = '/_framework'): Plugin {
  const absoluteSource = resolve(sourceDir)

  return {
    name: 'csharp-elevator-saga:wasm-bundle',

    configureServer(server: ViteDevServer) {
      server.middlewares.use(urlPath, (request, response, next) => {
        const relativePath = normalize(decodeURIComponent((request.url ?? '/').split('?')[0])).replace(/^[\\/]+/, '')
        const filePath = join(absoluteSource, relativePath)

        if (relativePath.length === 0 || !filePath.startsWith(absoluteSource) || !existsSync(filePath)) {
          next()
          return
        }

        const stats = statSync(filePath)
        if (stats.isDirectory()) {
          next()
          return
        }

        response.setHeader('Content-Type', MIME_TYPES[extname(filePath)] ?? 'application/octet-stream')
        response.setHeader('Content-Length', stats.size)
        response.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
        response.setHeader('Cross-Origin-Embedder-Policy', 'credentialless')
        createReadStream(filePath).pipe(response)
      })
    },

    closeBundle() {
      if (!existsSync(absoluteSource)) {
        this.warn(`[wasm-bundle] ${absoluteSource} is missing. Run "npm run build:wasm" first.`)
        return
      }

      const target = resolve(this.environment?.config.build.outDir ?? 'dist', urlPath.replace(/^\//, ''))
      cpSync(absoluteSource, target, { recursive: true })
    },
  }
}
