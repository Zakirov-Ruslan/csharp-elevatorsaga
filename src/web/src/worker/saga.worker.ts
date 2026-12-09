// Hosts the .NET WebAssembly runtime. Nothing here touches the DOM, which is what makes
// running the whole simulation off the main thread possible.
//
// Two .NET WASM interop details shape this file:
//  * dotnet.create() must be awaited at module scope (top-level await). Awaiting it from
//    inside a message handler never resolves, because the worker event loop stays blocked.
//  * [JSExport] members are exposed per C# namespace: exports.CSharpElevatorSaga.Wasm.SagaExports.

import type {
  ApiMetadata,
  CompileOutcome,
  LevelInfo,
  OverrideSnippet,
  SimulationState,
  StartOutcome,
} from '../lib/types'

interface SagaExports {
  Initialize(): string
  GetLevelsJson(): string
  CompileUserCode(code: string): string
  StartLevel(levelNumber: number, seed: number): string
  PreviewLevel(levelNumber: number): string
  GetSimulationStateJson(dtSeconds: number): string
  GetSimulationStateSnapshotJson(): string
  SetPaused(paused: boolean): void
  SetTimeScale(timeScale: number): void
  StopSimulation(): void
  GetOverrideSnippetsJson(): string
  GetApiMetadataJson(): string
}

type HostMessage =
  | { kind: 'compile'; code: string; id: number }
  | { kind: 'start'; level: number; seed: number; id: number }
  | { kind: 'preview'; level: number; id: number }
  | { kind: 'frame'; dt: number; id: number }
  | { kind: 'snapshot'; id: number }
  | { kind: 'pause'; paused: boolean }
  | { kind: 'timeScale'; value: number }
  | { kind: 'stop' }
  | { kind: 'levels'; id: number }
  | { kind: 'snippets'; id: number }
  | { kind: 'api'; id: number }

// Must stay base-aware: on GitHub Pages the site lives under /<repo>/, and a root-relative
// '/_framework/dotnet.js' would be fetched from the domain root.
const FRAMEWORK_URL = `${import.meta.env.BASE_URL}_framework/dotnet.js`

function progress(stage: string) {
  self.postMessage({ type: 'progress', stage })
}

function reply(id: number, value: unknown) {
  self.postMessage({ type: 'response', id, ok: true, value })
}

function replyError(id: number, error: unknown) {
  self.postMessage({ type: 'response', id, ok: false, error: String(error) })
}

function parseJson<T>(payload: string): T {
  return JSON.parse(payload) as T
}

async function bootRuntime(): Promise<SagaExports> {
  progress('Loading dotnet.js')
  const runtimeUrl = new URL(FRAMEWORK_URL, self.location.origin).href
  const { dotnet } = (await import(/* @vite-ignore */ runtimeUrl)) as {
    dotnet: { create(): Promise<unknown> }
  }

  progress('Creating runtime')
  const runtime = (await dotnet.create()) as {
    runMain(): Promise<void>
    getConfig(): { mainAssemblyName: string }
    getAssemblyExports(name: string): Promise<Record<string, unknown>>
  }

  progress('Reading assembly exports')
  const exported = await runtime.getAssemblyExports(runtime.getConfig().mainAssemblyName)
  const saga = (exported.CSharpElevatorSaga as { Wasm?: { SagaExports?: SagaExports } } | undefined)?.Wasm
    ?.SagaExports

  if (!saga) {
    throw new Error('SagaExports were not found in the WebAssembly assembly.')
  }

  progress('Initializing compiler')
  saga.Initialize()

  await runtime.runMain()
  return saga
}

let saga: SagaExports

try {
  saga = await bootRuntime()
  self.postMessage({ type: 'ready' })
} catch (error) {
  self.postMessage({ type: 'boot-error', error: String(error) })
  throw error
}

self.onmessage = (event: MessageEvent<HostMessage>) => {
  const message = event.data

  try {
    switch (message.kind) {
      case 'compile': {
        reply(message.id, parseJson<CompileOutcome>(saga.CompileUserCode(message.code)))
        return
      }

      case 'start': {
        reply(message.id, parseJson<StartOutcome>(saga.StartLevel(message.level, message.seed)))
        return
      }

      case 'preview': {
        reply(message.id, parseJson<SimulationState>(saga.PreviewLevel(message.level)))
        return
      }

      case 'frame': {
        reply(message.id, parseJson<SimulationState>(saga.GetSimulationStateJson(message.dt)))
        return
      }

      case 'snapshot': {
        reply(message.id, parseJson<SimulationState>(saga.GetSimulationStateSnapshotJson()))
        return
      }

      case 'pause': {
        saga.SetPaused(message.paused)
        return
      }

      case 'timeScale': {
        saga.SetTimeScale(message.value)
        return
      }

      case 'stop': {
        saga.StopSimulation()
        return
      }

      case 'levels': {
        reply(message.id, parseJson<LevelInfo[]>(saga.GetLevelsJson()))
        return
      }

      case 'snippets': {
        reply(message.id, parseJson<OverrideSnippet[]>(saga.GetOverrideSnippetsJson()))
        return
      }

      case 'api': {
        reply(message.id, parseJson<ApiMetadata>(saga.GetApiMetadataJson()))
        return
      }
    }
  } catch (error) {
    if ('id' in message && typeof message.id === 'number') {
      replyError(message.id, error)
    }
  }
}
