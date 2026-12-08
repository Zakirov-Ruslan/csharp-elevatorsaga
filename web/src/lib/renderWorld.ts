import type { SimulationState } from './types'

/** Layout constants mirrored from the original game's CSS. */
const FLOOR_HEIGHT = 50
const WORLD_LEFT_PADDING = 70
const WORLD_RIGHT_PADDING = 130
const ELEVATOR_INSET = 5
const MIN_SCALE = 1
const MAX_SCALE = 3.2

const COLORS = {
  background: '#f7f4ee',
  shaft: '#e3ded4',
  floorLine: '#c9c2b4',
  floorText: '#6f6656',
  elevatorBody: '#3b3f4a',
  elevatorBodyEmpty: '#565c6b',
  elevatorDoor: '#8e97a8',
  passenger: '#e4572e',
  passengerChild: '#f2a541',
  passengerFemale: '#8f3985',
  pressedButton: '#f6c445',
  buttonOff: '#d8d2c4',
  upArrow: '#2e933c',
  downArrow: '#c3423f',
  error: '#b3261e',
}

export interface WorldViewport {
  /** Logical world width in original-world units. */
  width: number
  /** Logical world height in original-world units. */
  height: number
  /** Zoom factor applied when drawing. */
  scale: number
  floorCount: number
}

/**
 * Computes the logical world box and a zoom factor that fills the available area while
 * keeping simulation coordinates identical to the original game.
 */
export function worldViewport(
  state: SimulationState | null,
  availableWidth = 0,
  availableHeight = 0,
): WorldViewport {
  const floorCount = Math.max(1, state?.floors.length ?? 1)
  const elevatorExtent = (state?.elevators ?? []).reduce(
    (max, elevator) => Math.max(max, elevator.x + elevator.width),
    WORLD_LEFT_PADDING,
  )

  const width = Math.max(elevatorExtent + WORLD_RIGHT_PADDING, 420)
  const height = floorCount * FLOOR_HEIGHT

  const scaleX = availableWidth > 0 ? (availableWidth - 24) / width : 1
  const scaleY = availableHeight > 0 ? (availableHeight - 24) / height : 1
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(scaleX, scaleY)))

  return { width, height, scale, floorCount }
}

/**
 * Renders one frame. The whole state arrives from a single .NET call, so this function does
 * one linear pass per entity group and never asks the simulation for anything else.
 */
export function renderWorld(
  canvas: HTMLCanvasElement,
  state: SimulationState | null,
  viewport: WorldViewport,
): void {
  const dpr = window.devicePixelRatio || 1
  const cssWidth = Math.round(viewport.width * viewport.scale)
  const cssHeight = Math.round(viewport.height * viewport.scale)

  if (canvas.width !== Math.round(cssWidth * dpr) || canvas.height !== Math.round(cssHeight * dpr)) {
    canvas.width = Math.round(cssWidth * dpr)
    canvas.height = Math.round(cssHeight * dpr)
    canvas.style.width = `${cssWidth}px`
    canvas.style.height = `${cssHeight}px`
  }

  const context = canvas.getContext('2d')
  if (!context) {
    return
  }

  context.setTransform(dpr, 0, 0, dpr, 0, 0)
  context.clearRect(0, 0, cssWidth, cssHeight)
  context.fillStyle = COLORS.background
  context.fillRect(0, 0, cssWidth, cssHeight)
  context.scale(viewport.scale, viewport.scale)

  if (!state) {
    context.fillStyle = COLORS.floorText
    context.font = '14px system-ui, sans-serif'
    context.textBaseline = 'top'
    context.fillText('Press Run to start the simulation', 16, 24)
    return
  }

  drawShafts(context, state)
  drawFloors(context, state, viewport.width)
  drawWaitingPassengers(context, state)
  drawElevators(context, state)
  drawErrorBanner(context, state, viewport.width)
}

function drawFloors(context: CanvasRenderingContext2D, state: SimulationState, worldWidth: number) {
  context.font = '13px ui-monospace, monospace'
  context.textBaseline = 'middle'

  for (const floor of state.floors) {
    const y = floor.y + FLOOR_HEIGHT

    context.strokeStyle = COLORS.floorLine
    context.lineWidth = 1
    context.beginPath()
    context.moveTo(0, y)
    context.lineTo(worldWidth, y)
    context.stroke()

    context.fillStyle = COLORS.floorText
    context.fillText(String(floor.level), 10, y - FLOOR_HEIGHT / 2)

    drawArrow(context, 30, y - FLOOR_HEIGHT / 2 - 6, true, floor.up)
    drawArrow(context, 30, y - FLOOR_HEIGHT / 2 + 6, false, floor.down)
  }
}

function drawArrow(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  up: boolean,
  active: boolean,
) {
  context.fillStyle = active ? (up ? COLORS.upArrow : COLORS.downArrow) : COLORS.buttonOff
  context.beginPath()
  if (up) {
    context.moveTo(x, y - 4)
    context.lineTo(x - 4.5, y + 2.5)
    context.lineTo(x + 4.5, y + 2.5)
  } else {
    context.moveTo(x, y + 4)
    context.lineTo(x - 4.5, y - 2.5)
    context.lineTo(x + 4.5, y - 2.5)
  }
  context.closePath()
  context.fill()
}

function drawShafts(context: CanvasRenderingContext2D, state: SimulationState) {
  context.fillStyle = COLORS.shaft
  for (const elevator of state.elevators) {
    context.fillRect(
      elevator.x - ELEVATOR_INSET,
      0,
      elevator.width + ELEVATOR_INSET * 2,
      state.floors.length * FLOOR_HEIGHT,
    )
  }
}

function drawWaitingPassengers(context: CanvasRenderingContext2D, state: SimulationState) {
  const firstShaftX = state.elevators[0] ? state.elevators[0].x - ELEVATOR_INSET - 14 : Number.POSITIVE_INFINITY

  for (const floor of state.floors) {
    const y = floor.y + FLOOR_HEIGHT / 2
    let offset = 0
    for (const passenger of floor.waiting) {
      const x = 46 + offset * 11
      if (x > firstShaftX) {
        break
      }

      drawPassenger(context, x, y, passenger.type, 0.85)
      offset++
    }

    if (floor.waiting.length > offset) {
      context.fillStyle = COLORS.floorText
      context.font = '11px ui-monospace, monospace'
      context.textBaseline = 'middle'
      context.fillText(`+${floor.waiting.length - offset}`, 46 + offset * 11, y)
    }
  }
}

function drawElevators(context: CanvasRenderingContext2D, state: SimulationState) {
  const height = FLOOR_HEIGHT - 10

  for (const elevator of state.elevators) {
    const top = elevator.y + 5

    context.fillStyle = elevator.passengers.length > 0 ? COLORS.elevatorBody : COLORS.elevatorBodyEmpty
    context.beginPath()
    context.roundRect(elevator.x, top, elevator.width, height, 4)
    context.fill()

    context.fillStyle = COLORS.elevatorDoor
    context.fillRect(elevator.x + elevator.width / 2 - 1.5, top + 4, 3, height - 8)

    let slot = 0
    for (const passenger of elevator.passengers) {
      drawPassenger(context, elevator.x + 7 + slot * 9, top + height - 9, passenger.type, 0.95)
      slot++
    }

    // Destination buttons as dots on the shaft edge.
    for (const floorNumber of elevator.pressed) {
      const floorY = state.floors[floorNumber]?.y
      if (floorY === undefined) {
        continue
      }

      context.fillStyle = COLORS.pressedButton
      context.beginPath()
      context.arc(elevator.x + elevator.width + 9, floorY + FLOOR_HEIGHT / 2, 3, 0, Math.PI * 2)
      context.fill()
    }

    context.fillStyle = COLORS.floorText
    context.font = '10px ui-monospace, monospace'
    context.textBaseline = 'top'
    context.fillText(`#${elevator.index}`, elevator.x, 2)
  }
}

function drawPassenger(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  type: 'child' | 'female' | 'male',
  scale: number,
) {
  context.fillStyle =
    type === 'child' ? COLORS.passengerChild : type === 'female' ? COLORS.passengerFemale : COLORS.passenger
  context.beginPath()
  context.arc(x, y, 4.5 * scale, 0, Math.PI * 2)
  context.fill()
}

function drawErrorBanner(context: CanvasRenderingContext2D, state: SimulationState, worldWidth: number) {
  if (!state.error) {
    return
  }

  context.fillStyle = 'rgba(179, 38, 30, 0.1)'
  context.fillRect(0, 0, worldWidth, 20)
  context.fillStyle = COLORS.error
  context.font = '11px ui-monospace, monospace'
  context.textBaseline = 'middle'
  context.fillText(truncate(state.error, Math.floor(worldWidth / 6)), 6, 10)
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, Math.max(0, max - 1))}…`
}
