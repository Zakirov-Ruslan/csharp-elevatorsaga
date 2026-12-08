import { useCallback, useEffect, useRef, useState } from 'react'
import { CodeEditor } from '../components/CodeEditor'
import { PassengerPresenter } from '../lib/passengerPresenter'
import { SagaEngine } from '../lib/SagaEngine'
import { renderWorld, worldViewport } from '../lib/renderWorld'
import type {
  ApiMetadata,
  CompileDiagnostic,
  CompileOutcome,
  LevelInfo,
  OverrideSnippet,
  SimulationState,
} from '../lib/types'
import { DEFAULT_CONTROLLER_CODE } from '../lib/defaultCode'

const CODE_STORAGE_KEY = 'csharp-elevator-saga:code'
const LEVEL_STORAGE_KEY = 'csharp-elevator-saga:level'

type EngineStatus = 'booting' | 'ready' | 'error'

export function GamePage() {
  const engineRef = useRef<SagaEngine | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const stateRef = useRef<SimulationState | null>(null)
  const presenterRef = useRef<PassengerPresenter | null>(null)
  const frameHandle = useRef<number | null>(null)
  const lastTimestamp = useRef<number | null>(null)
  const running = useRef(false)

  const [status, setStatus] = useState<EngineStatus>('booting')
  const [statusMessage, setStatusMessage] = useState('Booting .NET runtime…')
  const [code, setCode] = useState(() => localStorage.getItem(CODE_STORAGE_KEY) ?? DEFAULT_CONTROLLER_CODE)
  const [diagnostics, setDiagnostics] = useState<CompileDiagnostic[]>([])
  const [snippets, setSnippets] = useState<OverrideSnippet[]>([])
  const [levels, setLevels] = useState<LevelInfo[]>([])
  const [levelNumber, setLevelNumber] = useState(() => Number(localStorage.getItem(LEVEL_STORAGE_KEY) ?? '1'))
  const [stats, setStats] = useState<SimulationState | null>(null)
  const [busyAction, setBusyAction] = useState<'compile' | 'run' | null>(null)
  const [paused, setPaused] = useState(true)
  const [timeScale, setTimeScale] = useState(1)
  const [compileInfo, setCompileInfo] = useState<string>('')
  const [problemsOpen, setProblemsOpen] = useState(false)
  const [hasCompileResult, setHasCompileResult] = useState(false)
  const [apiMetadata, setApiMetadata] = useState<ApiMetadata | null>(null)

  const currentLevel = levels.find((level) => level.number === levelNumber) ?? null

  useEffect(() => {
    localStorage.setItem(CODE_STORAGE_KEY, code)
  }, [code])

  useEffect(() => {
    localStorage.setItem(LEVEL_STORAGE_KEY, String(levelNumber))
  }, [levelNumber])

  // Boot the runtime once.
  useEffect(() => {
    const engine = new SagaEngine()
    engineRef.current = engine
    engine.onProgress = (stage) => setStatusMessage(stage)
    let disposed = false

    engine
      .init()
      .then(async () => {
        if (disposed) {
          return
        }

        setStatus('ready')
        setStatusMessage('Runtime ready')
        const [levelList, snippetList, api] = await Promise.all([
          engine.levels(),
          engine.snippets(),
          engine.api(),
        ])
        if (!disposed) {
          setLevels(levelList)
          setSnippets(snippetList)
          setApiMetadata(api)
        }
      })
      .catch((error: unknown) => {
        if (disposed) {
          return
        }

        setStatus('error')
        setStatusMessage(error instanceof Error ? error.message : String(error))
      })

    return () => {
      disposed = true
      if (frameHandle.current !== null) {
        cancelAnimationFrame(frameHandle.current)
      }

      engine.dispose()
      engineRef.current = null
    }
  }, [])

  const getPresenter = useCallback(() => {
    if (!presenterRef.current) {
      presenterRef.current = new PassengerPresenter()
    }

    return presenterRef.current
  }, [])

  // Draw loop: exactly one .NET call per animation frame, then one canvas pass.
  const drawFrame = useCallback((timestamp: number) => {
    const engine = engineRef.current
    if (!engine) {
      return
    }

    const presenter = getPresenter()
    const previous = lastTimestamp.current
    lastTimestamp.current = timestamp

    if (!running.current) {
      frameHandle.current = requestAnimationFrame(drawFrame)
      return
    }

    const dtSeconds = previous === null ? 0 : Math.min((timestamp - previous) / 1000, 0.25)

    engine
      .frame(dtSeconds)
      .then((state) => {
        stateRef.current = state
        setStats(state)
        setPaused(state.paused)

        if (state.paused) {
          running.current = false
          engine.setPaused(true)
        }

        const visuals = presenter.update(state)
        const canvas = canvasRef.current
        if (canvas) {
          renderWorld(canvas, state, measureViewport(state), visuals)
        }
      })
      .catch((error: unknown) => {
        running.current = false
        setStatusMessage(error instanceof Error ? error.message : String(error))
      })

    frameHandle.current = requestAnimationFrame(drawFrame)
  }, [])

  useEffect(() => {
    frameHandle.current = requestAnimationFrame(drawFrame)
    return () => {
      if (frameHandle.current !== null) {
        cancelAnimationFrame(frameHandle.current)
      }
    }
  }, [drawFrame])

  const recordCompile = useCallback((compile: CompileOutcome) => {
    setDiagnostics(compile.diagnostics)
    setHasCompileResult(true)
    setProblemsOpen(true)
    setCompileInfo(
      compile.success
        ? `Compiled ${compile.controllerType} in ${compile.elapsedMs ?? 0} ms${compile.fromCache ? ' (cached)' : ''}`
        : 'Compilation failed',
    )
  }, [])

  const compileCode = useCallback(async () => {
    const engine = engineRef.current
    if (!engine || status !== 'ready' || busyAction !== null) {
      return
    }

    setBusyAction('compile')
    try {
      recordCompile(await engine.compile(code))
    } catch (error) {
      setCompileInfo(error instanceof Error ? error.message : String(error))
    } finally {
      setBusyAction(null)
    }
  }, [busyAction, code, recordCompile, status])

  const toggleProblems = useCallback(() => {
    setProblemsOpen((open) => !open)
  }, [])

  const apply = useCallback(async () => {
    const engine = engineRef.current
    if (!engine || status !== 'ready' || busyAction !== null) {
      return
    }

    setBusyAction('run')
    try {
      const compile = await engine.compile(code)
      recordCompile(compile)

      if (!compile.success) {
        return
      }

      const start = await engine.startLevel(levelNumber, seedFor(levelNumber))
      if (!start.started) {
        setCompileInfo(start.reason ?? 'Could not start the level')
        return
      }

      lastTimestamp.current = null
      running.current = true
      setPaused(false)
      engine.setPaused(false)

      const snapshot = await engine.snapshot()
      stateRef.current = snapshot
      setStats(snapshot)
      const presenter = getPresenter()
      presenter.reset()
      const visuals = presenter.update(snapshot)
      const canvas = canvasRef.current
      if (canvas) {
        renderWorld(canvas, snapshot, measureViewport(snapshot), visuals)
      }
    } catch (error) {
      setCompileInfo(error instanceof Error ? error.message : String(error))
    } finally {
      setBusyAction(null)
    }
  }, [busyAction, code, getPresenter, levelNumber, recordCompile, status])

  const togglePause = useCallback(() => {
    const engine = engineRef.current
    if (!engine) {
      return
    }

    if (running.current) {
      running.current = false
      engine.setPaused(true)
      setPaused(true)
      return
    }

    if (stateRef.current?.challenge !== 'running') {
      return
    }

    lastTimestamp.current = null
    running.current = true
    engine.setPaused(false)
    setPaused(false)
  }, [])

  const changeTimeScale = useCallback((factor: number) => {
    setTimeScale((current) => {
      const next = Math.min(40, Math.max(1, Math.round(current * factor)))
      engineRef.current?.setTimeScale(next)
      return next
    })
  }, [])

  const requestSnippets = useCallback(() => {
    const engine = engineRef.current
    if (!engine || snippets.length > 0) {
      return
    }

    engine
      .snippets()
      .then(setSnippets)
      .catch(() => setSnippets([]))
  }, [snippets.length])

  const resetCode = useCallback(() => {
    setCode(DEFAULT_CONTROLLER_CODE)
    setDiagnostics([])
    setHasCompileResult(false)
    setCompileInfo('Reset to the default controller')
  }, [])

  const errorCount = diagnostics.filter((diagnostic) => diagnostic.severity === 'error').length

  const measureViewport = useCallback((state: SimulationState | null) => {
    const stage = stageRef.current
    return worldViewport(state, stage?.clientWidth ?? 0, stage?.clientHeight ?? 0)
  }, [])

  // Re-render on resize so the canvas keeps filling its panel.
  useEffect(() => {
    const onResize = () => {
      const canvas = canvasRef.current
      if (canvas) {
        renderWorld(canvas, stateRef.current, measureViewport(stateRef.current), getPresenter().frame)
      }
    }

    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [getPresenter, measureViewport])

  return (
    <main className="game-layout">
      <section className="stage-panel">
        <header className="stage-header">
          <div className="stage-header__level">
            <label htmlFor="level-select">Challenge</label>
            <select
              id="level-select"
              value={levelNumber}
              onChange={(event) => setLevelNumber(Number(event.target.value))}
            >
              {levels.map((level) => (
                <option key={level.number} value={level.number}>
                  #{level.number} — {level.condition}
                </option>
              ))}
            </select>
          </div>

          <div className="stage-header__controls">
            <button type="button" className="button button--ghost" onClick={() => changeTimeScale(1 / 1.618)}>
              −
            </button>
            <span className="time-scale">{timeScale}×</span>
            <button type="button" className="button button--ghost" onClick={() => changeTimeScale(1.618)}>
              +
            </button>
            <button type="button" className="button" onClick={togglePause} disabled={status !== 'ready'}>
              {paused ? 'Resume' : 'Pause'}
            </button>
          </div>
        </header>

        <div className="stage-canvas" ref={stageRef}>
          <canvas ref={canvasRef} />
        </div>

        <div className="stage-stats">
          <Stat label="Transported" value={stats?.transported ?? 0} />
          <Stat label="Per sec" value={(stats?.transportedPerSec ?? 0).toFixed(2)} />
          <Stat label="Elapsed" value={`${(stats?.elapsed ?? 0).toFixed(1)}s`} />
          <Stat label="Max wait" value={`${(stats?.maxWait ?? 0).toFixed(1)}s`} />
          <Stat label="Moves" value={stats?.moves ?? 0} />
          <Stat
            label="Status"
            value={
              stats?.challenge === 'succeeded'
                ? 'Succeeded'
                : stats?.challenge === 'failed'
                  ? 'Failed'
                  : paused
                    ? 'Paused'
                    : 'Running'
            }
            tone={stats?.challenge === 'succeeded' ? 'ok' : stats?.challenge === 'failed' ? 'bad' : undefined}
          />
        </div>

        {currentLevel && (
          <p className="stage-condition">
            {currentLevel.floors} floors · {currentLevel.elevators} elevators · {currentLevel.spawnRate} pax/s ·
            capacity {currentLevel.capacities.join('/')}
          </p>
        )}

        <div className="stage-status">
          <span className={`status-dot status-dot--${status}`} />
          <span>{status === 'ready' ? compileInfo || statusMessage : statusMessage}</span>
          {errorCount > 0 && <span className="stage-status__errors">{errorCount} error(s)</span>}
        </div>
      </section>

      <CodeEditor
        value={code}
        onChange={setCode}
        diagnostics={diagnostics}
        snippets={snippets}
        onRequestSnippets={requestSnippets}
        onCompile={compileCode}
        onRun={apply}
        onResetCode={resetCode}
        busyAction={busyAction}
        problemsOpen={problemsOpen}
        hasCompileResult={hasCompileResult}
        onToggleProblems={toggleProblems}
        apiMetadata={apiMetadata}
      />
    </main>
  )
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: 'ok' | 'bad' }) {
  return (
    <div className={`stat${tone ? ` stat--${tone}` : ''}`}>
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
    </div>
  )
}

function seedFor(levelNumber: number): number {
  return levelNumber * 7919
}
