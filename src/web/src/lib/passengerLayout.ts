import type { SimulationState } from './types'

/** Layout constants shared by the renderer and the passenger animation layer. */
export const FLOOR_HEIGHT = 50
export const ELEVATOR_INSET = 5

const ELEVATOR_TOP_INSET = 5
const ELEVATOR_HEIGHT = FLOOR_HEIGHT - 10
const PASSENGER_FOOT_OFFSET = 8
const WAITING_START_X = 46
const WAITING_STEP_X = 11
const MAX_WAITING_SLOTS = 12

/** Feet position of someone standing on a floor, in world units. */
export function floorPassengerY(floor: { y: number }): number {
  return floor.y + FLOOR_HEIGHT - PASSENGER_FOOT_OFFSET
}

export function waitingSlotX(offset: number): number {
  return WAITING_START_X + offset * WAITING_STEP_X
}

/** Right edge of the band where queueing passengers may stand. */
export function waitingBandRight(state: SimulationState): number {
  const firstShaft = state.elevators[0]
  return firstShaft ? firstShaft.x - ELEVATOR_INSET - 14 : waitingSlotX(MAX_WAITING_SLOTS)
}

export function waitingSlotCapacity(state: SimulationState): number {
  const slotCount = Math.floor((waitingBandRight(state) - WAITING_START_X) / WAITING_STEP_X) + 1
  return Math.max(0, Math.min(MAX_WAITING_SLOTS + 1, slotCount))
}

/** Position of a passenger slot inside an elevator, in the elevator's local coordinates. */
export function elevatorSlotLocal(slot: number): { x: number; y: number } {
  return {
    x: 7 + slot * 9,
    y: ELEVATOR_TOP_INSET + ELEVATOR_HEIGHT - 3,
  }
}
