import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import type { Bounds } from '../../core/layout/types'

/** Where the chart's 0, 0 sits on screen, and how large it is drawn. */
export interface Viewport {
  x: number
  y: number
  scale: number
}

/** Large trees may go further out than this, as far as it takes to fit them. */
const MIN_SCALE = 0.1
const MAX_SCALE = 3
const READABLE_SCALE = 0.55
const MARGIN = 40
/** Room for the boxes of controls above and below. */
const TOP = 88
const BOTTOM = 92
const GLIDE_MS = 350
const DRAG_START = 4

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Moves and zooms a chart. Whenever centreKey changes it glides back so that 0, 0 is at the anchor. */
export function usePanZoom(ref: RefObject<SVGSVGElement | null>, bounds: Bounds, centreKey: string, [anchorX, anchorY]: [number, number]) {
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [view, setView] = useState<Viewport>({ x: 0, y: 0, scale: 1 })
  const [dragging, setDragging] = useState(false)
  const current = useRef(view)
  const frame = useRef(0)
  const drag = useRef<{ x: number; y: number; from: Viewport; moved: boolean } | null>(null)

  const jump = useCallback((next: Viewport) => {
    cancelAnimationFrame(frame.current)
    current.current = next
    setView(next)
  }, [])

  const glide = useCallback(
    (to: Viewport) => {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return jump(to)
      cancelAnimationFrame(frame.current)
      const from = current.current
      const start = performance.now()
      const step = (now: number) => {
        const t = clamp((now - start) / GLIDE_MS, 0, 1)
        const ease = 1 - (1 - t) ** 3
        const mix = (a: number, b: number) => a + (b - a) * ease
        current.current = { x: mix(from.x, to.x), y: mix(from.y, to.y), scale: mix(from.scale, to.scale) }
        setView(current.current)
        if (t < 1) frame.current = requestAnimationFrame(step)
      }
      frame.current = requestAnimationFrame(step)
    },
    [jump]
  )

  const width = bounds.right - bounds.left
  const height = bounds.bottom - bounds.top
  const fitScale = Math.min(1, (size.width - MARGIN * 2) / width, (size.height - TOP - BOTTOM) / height)
  const minScale = Math.min(MIN_SCALE, Math.max(fitScale, 0.0001))

  const fitted = (): Viewport => {
    const scale = Math.max(fitScale, minScale)
    return {
      x: size.width / 2 - ((bounds.left + bounds.right) / 2) * scale,
      y: (TOP + size.height - BOTTOM) / 2 - ((bounds.top + bounds.bottom) / 2) * scale,
      scale
    }
  }
  const centred = (scale: number): Viewport => ({ x: size.width * anchorX, y: size.height * anchorY, scale })

  /** Zooms while keeping one point of the screen still: the pointer, or else the middle. */
  const zoom = useCallback(
    (factor: number, point?: { x: number; y: number }) => {
      const from = current.current
      const scale = clamp(from.scale * factor, minScale, MAX_SCALE)
      const { x, y } = point ?? { x: size.width / 2, y: size.height / 2 }
      const ratio = scale / from.scale
      const to = { x: x - (x - from.x) * ratio, y: y - (y - from.y) * ratio, scale }
      if (point) jump(to)
      else glide(to)
    },
    [size, minScale, jump, glide]
  )

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect
      setSize({ width, height })
    })
    observer.observe(ref.current!)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame.current)
    }
  }, [ref])

  const placed = useRef('')
  useLayoutEffect(() => {
    if (size.width === 0 || placed.current === centreKey) return
    if (placed.current) {
      glide(centred(Math.max(current.current.scale, READABLE_SCALE)))
    } else {
      // Start with the whole chart if it can be read at that size.
      const fit = fitted()
      jump(fit.scale >= READABLE_SCALE ? fit : centred(0.85))
    }
    placed.current = centreKey
  }, [size, centreKey])

  useEffect(() => {
    const svg = ref.current!
    // React's own wheel events cannot stop the page scrolling.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const box = svg.getBoundingClientRect()
      const speed = event.ctrlKey ? 0.01 : 0.0015
      const pixels = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY
      zoom(Math.exp(-pixels * speed), { x: event.clientX - box.left, y: event.clientY - box.top })
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [ref, zoom])

  /** Where each finger is. Two of them zoom. */
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const lift = (event: PointerEvent) => {
    fingers.current.delete(event.pointerId)
    drag.current = null
    setDragging(false)
  }
  const pinch = (event: PointerEvent) => {
    const before = [...fingers.current.values()]
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const after = [...fingers.current.values()]
    const spread = ([a, b]: typeof after) => Math.max(1, Math.hypot(a!.x - b!.x, a!.y - b!.y))
    const middle = ([a, b]: typeof after) => ({ x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 })
    const [from, to] = [middle(before), middle(after)]
    const box = event.currentTarget.getBoundingClientRect()
    jump({ ...current.current, x: current.current.x + to.x - from.x, y: current.current.y + to.y - from.y })
    zoom(spread(after) / spread(before), { x: to.x - box.left, y: to.y - box.top })
  }

  const handlers = {
    onPointerDown(event: PointerEvent) {
      if (event.button > 1) return
      if (event.pointerType === 'touch') {
        fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
        if (fingers.current.size === 2) {
          drag.current = null
          for (const id of fingers.current.keys()) event.currentTarget.setPointerCapture(id)
          return
        }
      }
      cancelAnimationFrame(frame.current)
      drag.current = { x: event.clientX, y: event.clientY, from: current.current, moved: false }
    },
    onPointerMove(event: PointerEvent) {
      if (fingers.current.size === 2 && fingers.current.has(event.pointerId)) return pinch(event)
      const start = drag.current
      if (!start) return
      const [dx, dy] = [event.clientX - start.x, event.clientY - start.y]
      if (!start.moved) {
        // Small movements are clicks. Capturing only now lets those reach the cards.
        if (Math.hypot(dx, dy) < DRAG_START) return
        start.moved = true
        event.currentTarget.setPointerCapture(event.pointerId)
        setDragging(true)
      }
      jump({ ...start.from, x: start.from.x + dx, y: start.from.y + dy })
    },
    onPointerUp: lift,
    onPointerCancel: lift
  }

  return {
    view,
    size,
    dragging,
    handlers,
    zoomIn: () => zoom(1.35),
    zoomOut: () => zoom(1 / 1.35),
    fit: () => glide(fitted()),
    centre: () => glide(centred(Math.max(current.current.scale, READABLE_SCALE))),
    pan: (dx: number, dy: number) => glide({ ...current.current, x: current.current.x + dx, y: current.current.y + dy })
  }
}
