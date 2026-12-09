#!/usr/bin/env node
// Publishes the .NET WebAssembly bundle and copies it into src/web/wasm/_framework, where the
// Vite plugin serves it at /_framework in dev and copies it into dist on build.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const webRoot = resolve(here, '..')
const srcRoot = resolve(webRoot, '..')
const repoRoot = resolve(srcRoot, '..')
const project = join(srcRoot, 'CSharpElevatorSaga.Wasm', 'CSharpElevatorSaga.Wasm.csproj')
const publishDir = join(repoRoot, 'artifacts', 'wasm-publish')
const target = join(webRoot, 'wasm', '_framework')

const configuration = process.env.DOTNET_CONFIGURATION ?? 'Release'
const skipBuild = process.argv.includes('--skip-build')
const ifMissing = process.argv.includes('--if-missing')

if (!skipBuild && !ifMissing) {
  console.log(`[build-wasm] publishing ${project} (${configuration})`)
  execFileSync(
    'dotnet',
    ['publish', project, '-c', configuration, '-o', publishDir, '--nologo'],
    { stdio: 'inherit' },
  )
}

const frameworkSource = join(publishDir, 'wwwroot', '_framework')
if (!existsSync(frameworkSource)) {
  if (ifMissing) {
    console.log('[build-wasm] no bundle yet, publishing first')
    execFileSync(
      'dotnet',
      ['publish', project, '-c', configuration, '-o', publishDir, '--nologo'],
      { stdio: 'inherit' },
    )
  } else {
    console.error(`[build-wasm] missing ${frameworkSource}. Run "dotnet publish" first.`)
    process.exit(1)
  }
}

rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
cpSync(frameworkSource, target, { recursive: true })

const count = readdirSync(target, { recursive: true })
  .filter((entry) => statSync(join(target, entry.toString())).isFile())
  .length

console.log(`[build-wasm] copied ${count} files into src/web/wasm/_framework`)
