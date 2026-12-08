import {
  elevatorSlotLocal,
  floorPassengerY,
  waitingSlotCapacity,
  waitingSlotX,
} from './passengerLayout'
import type { ElevatorState, PassengerType, SimulationState } from './types'

/** Mirrors `Passenger.EnterTimer` in the engine, and the dwell that covers it. */
const ENTER_SECONDS = 1.0
const EXIT_SECONDS_MIN = 1.0
const EXIT_SECONDS_MAX = 1.5
const EXIT_DISTANCE = 100
/** Above this speed passengers snap between positions instead of accumulating ghosts. */
const SNAP_TIME_SCALE = 8
const FALLBACK_ENTER_OFFSET_X = -14

export interface VisualPassenger {
  id: number
  type: PassengerType
  x: number
  y: number
}

export interface PassengerVisualFrame {
  waiting: VisualPassenger[]
  riders: VisualPassenger[]
  exiting: VisualPassenger[]
  waitingOverflow: Map<number, number>
}

interface WaitingEntry {
  id: number
  type: PassengerType
  phase: 'waiting'
  floorLevel: number
  /** Queue position on the floor, or -1 while the band is full. */
  slot: number
  x: number
  y: number
}

interface RidingEntry {
  id: number
  type: PassengerType
  phase: 'entering' | 'riding'
  elevatorIndex: number
  slot: number
  /** Entry point in the elevator's local coordinates. */
  fromLocalX: number
  fromLocalY: number
  elapsed: number
  x: number
  y: number
}

interface ExitingEntry {
  id: number
  type: PassengerType
  phase: 'exiting'
  fromX: number
  duration: number
  elapsed: number
  x: number
  y: number
}

type Entry = WaitingEntry | RidingEntry | ExitingEntry

function emptyFrame(): PassengerVisualFrame {
  return { waiting: [], riders: [], exiting: [], waitingOverflow: new Map() }
}

function firstFreeSlot(used: Set<number>, capacity: number): number {
  for (let slot = 0; slot < capacity; slot++) {
    if (!used.has(slot)) {
      return slot
    }
  }

  return -1
}

/**
 * Turns the discrete passenger lists of consecutive engine frames into a purely visual
 * animation: people queue on a floor, walk into an elevator slot (linear, one game second)
 * and walk out to the right after leaving it. The engine owns state, this class owns motion.
 */
export class PassengerPresenter {
  private entries = new Map<number, Entry>()
  private lastElapsed: number | null = null
  private currentFrame = emptyFrame()

  /** Visuals of the last `update` call, reused when the canvas is redrawn without stepping. */
  get frame(): PassengerVisualFrame {
    return this.currentFrame
  }

  reset(): void {
    this.entries.clear()
    this.lastElapsed = null
    this.currentFrame = emptyFrame()
  }

  update(state: SimulationState): PassengerVisualFrame {
    const snap = state.timeScale > SNAP_TIME_SCALE

    let dt = 0
    if (this.lastElapsed === null || state.elapsed < this.lastElapsed) {
      this.reset()
    } else {
      dt = state.elapsed - this.lastElapsed
    }
    this.lastElapsed = state.elapsed
    const previousPhases = new Map<number, Entry['phase']>()
    for (const [id, entry] of this.entries) {
      previousPhases.set(id, entry.phase)
    }

    const elevators = new Map<number, ElevatorState>()
    const riderById = new Map<number, ElevatorState>()
    const waitingById = new Set<number>()

    for (const elevator of state.elevators) {
      elevators.set(elevator.index, elevator)
      for (const passenger of elevator.passengers) {
        riderById.set(passenger.id, elevator)
      }
    }

    for (const floor of state.floors) {
      for (const passenger of floor.waiting) {
        waitingById.add(passenger.id)
      }
    }

    this.startExits(riderById, waitingById, snap)
    this.updateWaiting(state, riderById)
    this.updateRiders(state, riderById, elevators, snap)
    this.advance(state, elevators, dt, previousPhases)

    return this.buildFrame(state)
  }

  private startExits(
    riderById: Map<number, ElevatorState>,
    waitingById: Set<number>,
    snap: boolean,
  ): void {
    for (const entry of [...this.entries.values()]) {
      if (entry.phase === 'exiting' || riderById.has(entry.id)) {
        continue
      }

      if (entry.phase === 'waiting') {
        if (!waitingById.has(entry.id)) {
          this.entries.delete(entry.id)
        }
        continue
      }

      if (snap) {
        this.entries.delete(entry.id)
        continue
      }

      this.entries.set(entry.id, {
        id: entry.id,
        type: entry.type,
        phase: 'exiting',
        fromX: entry.x,
        duration: EXIT_SECONDS_MIN + Math.random() * (EXIT_SECONDS_MAX - EXIT_SECONDS_MIN),
        elapsed: 0,
        x: entry.x,
        y: entry.y,
      })
    }
  }

  private updateWaiting(state: SimulationState, riderById: Map<number, ElevatorState>): void {
    const capacity = Math.max(1, waitingSlotCapacity(state))

    for (const floor of state.floors) {
      const used = new Set<number>()
      for (const entry of this.entries.values()) {
        if (
          entry.phase === 'waiting' &&
          entry.floorLevel === floor.level &&
          entry.slot >= 0 &&
          !riderById.has(entry.id)
        ) {
          used.add(entry.slot)
        }
      }

      for (const passenger of floor.waiting) {
        const existing = this.entries.get(passenger.id)
        if (existing) {
          if (existing.phase !== 'waiting') {
            continue
          }

          existing.y = floorPassengerY(floor)
          if (existing.slot < 0) {
            const slot = firstFreeSlot(used, capacity)
            if (slot >= 0) {
              existing.slot = slot
              existing.x = waitingSlotX(slot)
              used.add(slot)
            }
          }
          continue
        }

        const slot = firstFreeSlot(used, capacity)
        if (slot >= 0) {
          used.add(slot)
        }

        this.entries.set(passenger.id, {
          id: passenger.id,
          type: passenger.type,
          phase: 'waiting',
          floorLevel: floor.level,
          slot,
          x: waitingSlotX(Math.max(0, slot)),
          y: floorPassengerY(floor),
        })
      }
    }
  }

  private updateRiders(
    state: SimulationState,
    riderById: Map<number, ElevatorState>,
    elevators: Map<number, ElevatorState>,
    snap: boolean,
  ): void {
    const usedSlots = new Map<number, Set<number>>()
    const slotsFor = (elevatorIndex: number): Set<number> => {
      let slots = usedSlots.get(elevatorIndex)
      if (!slots) {
        slots = new Set()
        usedSlots.set(elevatorIndex, slots)
      }
      return slots
    }

    // Keep existing occupants in their slots so the car does not shuffle when someone leaves.
    for (const entry of this.entries.values()) {
      if (entry.phase !== 'waiting' && entry.phase !== 'exiting' && riderById.has(entry.id)) {
        slotsFor(entry.elevatorIndex).add(entry.slot)
      }
    }

    for (const elevator of elevators.values()) {
      const used = slotsFor(elevator.index)
      const capacity = Math.max(1, elevator.maxPassengers)

      for (const passenger of elevator.passengers) {
        const existing = this.entries.get(passenger.id)
        if (existing && existing.phase !== 'waiting' && existing.phase !== 'exiting') {
          continue
        }

        const slot = firstFreeSlot(used, capacity)
        const reserved = slot >= 0 ? slot : 0
        if (slot >= 0) {
          used.add(slot)
        }

        const slotLocal = elevatorSlotLocal(reserved)
        const floor = state.floors[elevator.floor]
        const fromLocalX =
          existing && existing.phase === 'waiting' ? existing.x - elevator.x : FALLBACK_ENTER_OFFSET_X
        const fromLocalY =
          existing && existing.phase === 'waiting'
            ? existing.y - elevator.y
            : (floor ? floorPassengerY(floor) : elevator.y + slotLocal.y) - elevator.y

        const localX = snap ? slotLocal.x : fromLocalX
        const localY = snap ? slotLocal.y : fromLocalY

        this.entries.set(passenger.id, {
          id: passenger.id,
          type: passenger.type,
          phase: snap ? 'riding' : 'entering',
          elevatorIndex: elevator.index,
          slot: reserved,
          fromLocalX,
          fromLocalY,
          elapsed: 0,
          x: elevator.x + localX,
          y: elevator.y + localY,
        })
      }
    }
  }

  private advance(
    state: SimulationState,
    elevators: Map<number, ElevatorState>,
    dt: number,
    previousPhases: Map<number, Entry['phase']>,
  ): void {
    for (const entry of [...this.entries.values()]) {
      if (entry.phase === 'waiting') {
        const floor = state.floors[entry.floorLevel]
        if (floor) {
          entry.y = floorPassengerY(floor)
        }
        continue
      }

      // Entries whose phase changed this frame start at the position of the previous frame;
      // advancing them now would skip the part of the animation that happened before we saw it.
      const isNew = previousPhases.get(entry.id) !== entry.phase

      if (entry.phase === 'exiting') {
        if (!isNew) {
          entry.elapsed += dt
        }
        const progress = Math.min(1, entry.elapsed / entry.duration)
        entry.x = entry.fromX + EXIT_DISTANCE * progress
        if (progress >= 1) {
          this.entries.delete(entry.id)
        }
        continue
      }

      const elevator = elevators.get(entry.elevatorIndex)
      if (!elevator) {
        this.entries.delete(entry.id)
        continue
      }

      const slotLocal = elevatorSlotLocal(entry.slot)
      if (entry.phase === 'entering') {
        if (!isNew) {
          entry.elapsed += dt
        }
        const progress = Math.min(1, entry.elapsed / ENTER_SECONDS)
        entry.x = elevator.x + entry.fromLocalX + (slotLocal.x - entry.fromLocalX) * progress
        entry.y = elevator.y + entry.fromLocalY + (slotLocal.y - entry.fromLocalY) * progress
        if (progress >= 1) {
          entry.phase = 'riding'
        }
        continue
      }

      entry.x = elevator.x + slotLocal.x
      entry.y = elevator.y + slotLocal.y
    }
  }

  private buildFrame(state: SimulationState): PassengerVisualFrame {
    const waiting: VisualPassenger[] = []
    const riders: VisualPassenger[] = []
    const exiting: VisualPassenger[] = []
    const visibleWaiting = new Map<number, number>()

    for (const entry of this.entries.values()) {
      if (entry.phase === 'waiting') {
        if (entry.slot < 0) {
          continue
        }

        waiting.push({ id: entry.id, type: entry.type, x: entry.x, y: entry.y })
        visibleWaiting.set(entry.floorLevel, (visibleWaiting.get(entry.floorLevel) ?? 0) + 1)
        continue
      }

      const visual = { id: entry.id, type: entry.type, x: entry.x, y: entry.y }
      if (entry.phase === 'exiting') {
        exiting.push(visual)
      } else {
        riders.push(visual)
      }
    }

    const waitingOverflow = new Map<number, number>()
    for (const floor of state.floors) {
      const hidden = floor.waiting.length - (visibleWaiting.get(floor.level) ?? 0)
      if (hidden > 0) {
        waitingOverflow.set(floor.level, hidden)
      }
    }

    this.currentFrame = { waiting, riders, exiting, waitingOverflow }
    return this.currentFrame
  }
}
