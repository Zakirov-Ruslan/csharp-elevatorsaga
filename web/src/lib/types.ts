export type PassengerType = 'child' | 'female' | 'male'

export interface PassengerState {
  id: number
  dest: number
  weight: number
  type: PassengerType
}

export interface FloorState {
  level: number
  y: number
  up: boolean
  down: boolean
  waiting: PassengerState[]
}

export interface ElevatorState {
  index: number
  x: number
  y: number
  width: number
  floor: number
  direction: 'up' | 'down' | 'stopped'
  goingUp: boolean
  goingDown: boolean
  loadFactor: number
  maxPassengers: number
  velocity: number
  pressed: number[]
  queue: number[]
  passengers: PassengerState[]
}

export type ChallengeStatus = 'running' | 'succeeded' | 'failed'

export interface SimulationState {
  elapsed: number
  transported: number
  transportedPerSec: number
  maxWait: number
  avgWait: number
  moves: number
  paused: boolean
  timeScale: number
  challenge: ChallengeStatus
  error?: string
  floors: FloorState[]
  elevators: ElevatorState[]
}

export interface CompileDiagnostic {
  id: string
  severity: 'error' | 'warning' | 'info'
  message: string
  line: number
  column: number
  endLine: number
  endColumn: number
}

export interface CompileOutcome {
  success: boolean
  controllerType?: string | null
  elapsedMs?: number
  fromCache?: boolean
  diagnostics: CompileDiagnostic[]
  exception?: string
}

export interface LevelInfo {
  number: number
  condition: string
  floors: number
  elevators: number
  spawnRate: number
  capacities: number[]
}

export interface OverrideSnippet {
  name: string
  signature: string
  text: string
}

export interface StartOutcome {
  started: boolean
  level?: number
  condition?: string
  reason?: string
}
