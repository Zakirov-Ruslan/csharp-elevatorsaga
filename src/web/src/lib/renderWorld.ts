import type { PassengerVisualFrame, VisualPassenger } from './passengerPresenter'
import {
  ELEVATOR_INSET,
  FLOOR_HEIGHT,
  floorPassengerY,
  waitingBandRight,
} from './passengerLayout'
import type { ElevatorState, PassengerType, SimulationState } from './types'

/** Layout constants mirrored from the original game's CSS. */
const WORLD_LEFT_PADDING = 70
const WORLD_RIGHT_PADDING = 130
const MIN_SCALE = 0.2
const MAX_SCALE = 3.2

/** Screen pixels per world unit for labels: they keep their size instead of shrinking with the zoom. */
const LABEL_FONT_FLOOR = 12
const LABEL_FONT_ELEVATOR = 10
const LABEL_FONT_SMALL = 11
const LABEL_LEFT = 26
const LABEL_ARROWS_X = 36

const COLORS = {
  background: '#f7f4ee',
  shaft: '#e3ded4',
  floorLine: '#c9c2b4',
  floorText: '#6f6656',
  elevatorBody: '#3b3f4a',
  elevatorBodyEmpty: '#565c6b',
  passenger: '#e4572e',
  passengerChild: '#f2a541',
  passengerFemale: '#8f3985',
  pressedButton: '#f6c445',
  buttonOff: '#d8d2c4',
  upArrow: '#2e933c',
  downArrow: '#c3423f',
  indicatorOn: '#33ff44',
  indicatorOff: 'rgba(255, 255, 255, 0.2)',
  queueChip: 'rgba(10, 13, 18, 0.45)',
  queueSeparator: 'rgba(255, 255, 255, 0.35)',
  queueText: 'rgba(255, 255, 255, 0.7)',
  error: '#b3261e',
}

const PASSENGER_COLORS: Record<PassengerType, string> = {
  male: COLORS.passenger,
  female: COLORS.passengerFemale,
  child: COLORS.passengerChild,
}

/** Human silhouettes with the feet at (0, 0), so passengers stand on a floor line. */
const PASSENGER_PATHS: Record<PassengerType, Path2D> = {
  male: createAdultPath(),
  female: createFemalePath(),
  child: scalePath(createAdultPath(), 0.74),
}

const EMPTY_PASSENGERS: PassengerVisualFrame = {
  waiting: [],
  riders: [],
  exiting: [],
  waitingOverflow: new Map(),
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
 * keeping simulation coordinates identical to the original game. The factor is allowed to
 * drop below 1 so tall levels (21 floors) always fit into the stage instead of producing
 * scrollbars; labels are drawn separately at a fixed screen size.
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

  const scaleX = availableWidth > 0 ? (availableWidth - 24) / width : 0
  const scaleY = availableHeight > 0 ? (availableHeight - 24) / height : 0
  const scale =
    scaleX > 0 && scaleY > 0
      ? Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(scaleX, scaleY)))
      : 1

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
  passengers: PassengerVisualFrame = EMPTY_PASSENGERS,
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
  drawFloors(context, state, viewport.width, viewport.scale)
  drawWaitingPassengers(context, passengers)
  drawElevators(context, state)
  drawPassengerGroup(context, passengers.riders)
  drawPassengerGroup(context, passengers.exiting)

  context.setTransform(dpr, 0, 0, dpr, 0, 0)
  drawLabels(context, state, viewport, passengers)
}

/** Floor numbers, call arrows, elevator ids and the error banner, drawn at a fixed screen size. */
function drawLabels(
  context: CanvasRenderingContext2D,
  state: SimulationState,
  viewport: WorldViewport,
  passengers: PassengerVisualFrame,
) {
  const scale = viewport.scale
  const screenWidth = viewport.width * scale
  // Labels grow with the zoom, but only up to a point: at 3.2x a world-sized font would be huge.
  const ui = Math.min(1.5, Math.max(1, scale))

  context.textBaseline = 'middle'
  context.font = `${LABEL_FONT_FLOOR * ui}px ui-monospace, monospace`
  context.fillStyle = COLORS.floorText
  context.textAlign = 'right'

  for (const floor of state.floors) {
    const y = (floor.y + FLOOR_HEIGHT / 2) * scale
    context.fillText(String(floor.level), LABEL_LEFT * ui, y)
    drawCallArrow(context, LABEL_ARROWS_X * ui, y - 6 * ui, true, floor.up, ui)
    drawCallArrow(context, LABEL_ARROWS_X * ui, y + 6 * ui, false, floor.down, ui)
  }

  context.textAlign = 'left'
  context.textBaseline = 'top'
  context.fillStyle = COLORS.floorText
  context.font = `${LABEL_FONT_ELEVATOR * ui}px ui-monospace, monospace`
  for (const elevator of state.elevators) {
    context.fillText(`#${elevator.index}`, elevator.x * scale, 2)
  }

  if (passengers.waitingOverflow.size > 0) {
    context.fillStyle = COLORS.floorText
    context.font = `${LABEL_FONT_SMALL}px ui-monospace, monospace`
    context.textBaseline = 'middle'
    const overflowX = waitingBandRight(state) * scale + 4

    for (const floor of state.floors) {
      const hidden = passengers.waitingOverflow.get(floor.level)
      if (hidden) {
        context.fillText(`+${hidden}`, overflowX, floorPassengerY(floor) * scale - 6)
      }
    }
  }

  if (state.error) {
    const height = 18
    context.fillStyle = 'rgba(179, 38, 30, 0.1)'
    context.fillRect(0, 0, screenWidth, height)
    context.fillStyle = COLORS.error
    context.font = `${LABEL_FONT_SMALL}px ui-monospace, monospace`
    context.fillText(truncate(state.error, Math.floor(screenWidth / 6)), 6, height / 2)
  }
}

function drawFloors(
  context: CanvasRenderingContext2D,
  state: SimulationState,
  worldWidth: number,
  scale: number,
) {
  context.strokeStyle = COLORS.floorLine
  // Keep the separators one screen pixel wide at any zoom level.
  context.lineWidth = 1 / scale

  for (const floor of state.floors) {
    const y = floor.y + FLOOR_HEIGHT

    context.beginPath()
    context.moveTo(0, y)
    context.lineTo(worldWidth, y)
    context.stroke()
  }
}

function drawCallArrow(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  up: boolean,
  active: boolean,
  size = 1,
) {
  const color = active ? (up ? COLORS.upArrow : COLORS.downArrow) : COLORS.buttonOff
  drawArrow(context, x, y, up, size, color)
}

function drawArrow(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  up: boolean,
  size: number,
  color: string,
) {
  context.fillStyle = color
  context.beginPath()
  if (up) {
    context.moveTo(x, y - 4 * size)
    context.lineTo(x - 4 * size, y + 2.5 * size)
    context.lineTo(x + 4 * size, y + 2.5 * size)
  } else {
    context.moveTo(x, y + 4 * size)
    context.lineTo(x - 4 * size, y - 2.5 * size)
    context.lineTo(x + 4 * size, y - 2.5 * size)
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

function drawWaitingPassengers(context: CanvasRenderingContext2D, passengers: PassengerVisualFrame) {
  for (const passenger of passengers.waiting) {
    drawPassenger(context, passenger)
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

    // Boarding indicators as in the original game: green while on, dim while off.
    // Both on means the idle car accepts either direction; both off makes it private.
    const indicatorSize = 0.8
    const indicatorY = top + 8
    const upColor = elevator.goingUp ? COLORS.indicatorOn : COLORS.indicatorOff
    const downColor = elevator.goingDown ? COLORS.indicatorOn : COLORS.indicatorOff
    drawArrow(context, elevator.x + 6, indicatorY, true, indicatorSize, upColor)
    drawArrow(context, elevator.x + elevator.width - 6, indicatorY, false, indicatorSize, downColor)

    drawQueue(context, elevator, top)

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
  }
}

function drawQueue(context: CanvasRenderingContext2D, elevator: ElevatorState, top: number) {
  const queue = elevator.queue
  if (queue.length === 0) {
    return
  }

  const fontSize = 7
  const paddingX = 4
  const available = elevator.width - paddingX * 2 - 4
  context.font = `${fontSize}px ui-monospace, monospace`
  context.textAlign = 'left'
  context.textBaseline = 'middle'

  // Separators keep multi-digit floors apart; the next target is highlighted.
  const parts = queue.map(String)
  const widths = parts.map((part) => context.measureText(part).width)
  const separator = '·'
  const separatorWidth = context.measureText(separator).width

  let shown = 0
  let contentWidth = 0
  let showOverflow = false
  for (let count = parts.length; count >= 1; count--) {
    let width = widths.slice(0, count).reduce((sum, token) => sum + token, 0)
    width += separatorWidth * Math.max(0, count - 1)
    if (count < parts.length) {
      width += separatorWidth + context.measureText(`+${parts.length - count}`).width
    }
    if (width <= available) {
      shown = count
      contentWidth = width
      showOverflow = count < parts.length
      break
    }
  }

  if (shown === 0) {
    // Even the overflow marker does not fit; show the next target without it.
    shown = 1
    contentWidth = widths[0]
  }

  const x = elevator.x + elevator.width / 2 - contentWidth / 2
  const y = top + 18

  context.fillStyle = COLORS.queueChip
  context.beginPath()
  context.roundRect(x - paddingX, y - 5, contentWidth + paddingX * 2, 10, 3)
  context.fill()

  let cursor = x
  for (let index = 0; index < shown; index++) {
    if (index > 0) {
      context.fillStyle = COLORS.queueSeparator
      context.fillText(separator, cursor, y)
      cursor += separatorWidth
    }

    context.fillStyle = index === 0 ? COLORS.pressedButton : COLORS.queueText
    context.fillText(parts[index], cursor, y)
    cursor += widths[index]
  }

  if (showOverflow) {
    context.fillStyle = COLORS.queueSeparator
    context.fillText(separator, cursor, y)
    cursor += separatorWidth
    context.fillText(`+${parts.length - shown}`, cursor, y)
  }
}

function drawPassengerGroup(context: CanvasRenderingContext2D, passengers: VisualPassenger[]) {
  for (const passenger of passengers) {
    drawPassenger(context, passenger)
  }
}

function drawPassenger(context: CanvasRenderingContext2D, passenger: VisualPassenger) {
  context.save()
  context.translate(passenger.x, passenger.y)
  context.fillStyle = PASSENGER_COLORS[passenger.type]
  context.fill(PASSENGER_PATHS[passenger.type])
  context.restore()
}

function addHead(path: Path2D, x: number, y: number, radius: number) {
  path.moveTo(x + radius, y)
  path.arc(x, y, radius, 0, Math.PI * 2)
}

function addRoundedRect(
  path: Path2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2)
  path.moveTo(x + r, y)
  path.lineTo(x + width - r, y)
  path.arcTo(x + width, y, x + width, y + r, r)
  path.lineTo(x + width, y + height - r)
  path.arcTo(x + width, y + height, x + width - r, y + height, r)
  path.lineTo(x + r, y + height)
  path.arcTo(x, y + height, x, y + height - r, r)
  path.lineTo(x, y + r)
  path.arcTo(x, y, x + r, y, r)
  path.closePath()
}

function createAdultPath(): Path2D {
  const path = new Path2D()
  addHead(path, 0, -11, 2)
  addRoundedRect(path, -2.7, -8.7, 5.4, 5.6, 1.6)
  path.rect(-2.3, -3.4, 1.7, 3.4)
  path.rect(0.6, -3.4, 1.7, 3.4)
  return path
}

function createFemalePath(): Path2D {
  const path = new Path2D()
  addHead(path, 0, -11, 1.95)
  path.moveTo(-1.7, -8.7)
  path.lineTo(1.7, -8.7)
  path.lineTo(3.1, -2.6)
  path.lineTo(-3.1, -2.6)
  path.closePath()
  path.rect(-1.8, -2.8, 1.5, 2.8)
  path.rect(0.3, -2.8, 1.5, 2.8)
  return path
}

function scalePath(path: Path2D, factor: number): Path2D {
  const scaled = new Path2D()
  scaled.addPath(path, new DOMMatrix([factor, 0, 0, factor, 0, 0]))
  return scaled
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, Math.max(0, max - 1))}…`
}
