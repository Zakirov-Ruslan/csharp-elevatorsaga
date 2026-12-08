// Typed client for the .NET WebAssembly runtime hosted in a Web Worker.
// A single "frame" message per animation frame keeps JS <-> .NET chatter to one
// call per frame, and the worker keeps the UI thread off the simulation hot path.

import type {
  ApiMetadata,
  CompileOutcome,
  LevelInfo,
  OverrideSnippet,
  SimulationState,
  StartOutcome,
} from './types'
import sagaWorkerUrl from '../worker/saga.worker.ts?worker&url'

interface WorkerExports {
  SagaExports: {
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
}

type Pending = {
  resolve: (value: unknown) => void
  reject: (reason: unknown) => void
}

type HostMessage =
  | { kind: 'compile'; code: string }
  | { kind: 'start'; level: number; seed: number }
  | { kind: 'preview'; level: number }
  | { kind: 'frame'; dt: number }
  | { kind: 'snapshot' }
  | { kind: 'pause'; paused: boolean }
  | { kind: 'timeScale'; value: number }
  | { kind: 'stop' }
  | { kind: 'levels' }
  | { kind: 'snippets' }
  | { kind: 'api' }

type WorkerMessage =
  | { type: 'ready' }
  | { type: 'progress'; stage: string }
  | { type: 'response'; id: number; ok: true; value: unknown }
  | { type: 'response'; id: number; ok: false; error: string }
  | { type: 'boot-error'; error: string }

export class SagaEngine {
  private worker: Worker | null = null
  private readonly pending = new Map<number, Pending>()
  private nextId = 1
  private readyPromise: Promise<void> | null = null
  private readyResolve: (() => void) | null = null
  private readyReject: ((error: Error) => void) | null = null

  /** Reports boot stages, useful while the runtime initializes. */
  onProgress: ((stage: string) => void) | null = null

  /** Boots the .NET runtime inside the worker. Safe to call repeatedly. */
  init(): Promise<void> {
    if (this.readyPromise) {
      return this.readyPromise
    }

    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.readyResolve = resolve
      this.readyReject = reject
    })

    // `?worker&url` (imported above) makes Vite emit a real worker bundle in builds;
    // constructing the URL by hand would ship the raw .ts file.
    this.worker = new Worker(sagaWorkerUrl, {
      type: 'module',
      name: 'csharp-elevator-saga',
    })

    this.worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data
      if (message.type === 'ready') {
        this.readyResolve?.()
        return
      }

      if (message.type === 'progress') {
        this.onProgress?.(message.stage)
        return
      }

      if (message.type === 'boot-error') {
        this.readyReject?.(new Error(message.error))
        return
      }

      const request = this.pending.get(message.id)
      if (!request) {
        return
      }

      this.pending.delete(message.id)
      if (message.ok) {
        request.resolve(message.value)
      } else {
        request.reject(new Error(message.error))
      }
    }
    return this.readyPromise
  }

  get isReady(): boolean {
    return this.worker !== null
  }

  async compile(code: string): Promise<CompileOutcome> {
    return this.request<CompileOutcome>({ kind: 'compile', code })
  }

  async startLevel(level: number, seed = 0): Promise<StartOutcome> {
    return this.request<StartOutcome>({ kind: 'start', level, seed })
  }

  async preview(level: number): Promise<SimulationState> {
    return this.request<SimulationState>({ kind: 'preview', level })
  }

  async frame(dtSeconds: number): Promise<SimulationState> {
    return this.request<SimulationState>({ kind: 'frame', dt: dtSeconds })
  }

  async snapshot(): Promise<SimulationState> {
    return this.request<SimulationState>({ kind: 'snapshot' })
  }

  async levels(): Promise<LevelInfo[]> {
    return this.request<LevelInfo[]>({ kind: 'levels' })
  }

  async snippets(): Promise<OverrideSnippet[]> {
    return this.request<OverrideSnippet[]>({ kind: 'snippets' })
  }

  async api(): Promise<ApiMetadata> {
    return this.request<ApiMetadata>({ kind: 'api' })
  }

  setPaused(paused: boolean): void {
    this.worker?.postMessage({ kind: 'pause', paused } satisfies HostMessage)
  }

  setTimeScale(value: number): void {
    this.worker?.postMessage({ kind: 'timeScale', value } satisfies HostMessage)
  }

  stop(): void {
    this.worker?.postMessage({ kind: 'stop' } satisfies HostMessage)
  }

  dispose(): void {
    this.worker?.terminate()
    this.worker = null
    this.readyPromise = null
    this.pending.clear()
  }

  private request<T>(message: HostMessage): Promise<T> {
    const worker = this.worker
    if (!worker) {
      return Promise.reject(new Error('Engine is not initialized. Call init() first.'))
    }

    const id = this.nextId++
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject })
      worker.postMessage({ ...message, id })
    })
  }
}

export type { WorkerExports }

