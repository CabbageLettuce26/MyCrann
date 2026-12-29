import { Crosshair, Maximize, Minus, Plus, Printer } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import type { Bounds } from '../../core/layout/types'
import { ExportDialog, type Printable } from '../print/ExportDialog'
import { IS_VIEWER } from '../../viewer/mode'
import { Button } from '../ui'
import { usePanZoom } from './usePanZoom'

/** Shows any chart, with panning, zooming and the person menu. */
export function ChartCanvas({ bounds, centreKey, label, anchor = [0.5, 0.5], controls, legend, printable, draw }: {
  bounds: Bounds
  /** Changing this brings the focus person back into place. */
  centreKey: string
  label: string
  /** Where the focus person goes on screen, as parts of its width and height. */
  anchor?: [number, number]
  /** Shown top left. */
  controls?: ReactNode
  /** Shown bottom left. */
  legend?: ReactNode
  /** Adds a button for exporting and printing. */
  printable?: Printable
  /** Draws the part of the chart inside the area. */
  draw: (scale: number, area: Bounds) => ReactNode
}) {
  const svg = useRef<SVGSVGElement>(null)
  const [exporting, setExporting] = useState(false)
  const { view, size, dragging, handlers, zoomIn, zoomOut, fit, centre, pan } = usePanZoom(svg, bounds, centreKey, anchor)

  // Cards are drawn a little beyond the edges, in large steps, so that small moves redraw nothing.
  const STEP = 512 / 2 ** Math.floor(Math.log2(view.scale))
  const area = {
    left: Math.floor(-view.x / view.scale / STEP) * STEP,
    top: Math.floor(-view.y / view.scale / STEP) * STEP,
    right: Math.ceil((size.width - view.x) / view.scale / STEP) * STEP,
    bottom: Math.ceil((size.height - view.y) / view.scale / STEP) * STEP
  }

  const keys: Record<string, () => void> = {
    '+': zoomIn,
    '=': zoomIn,
    '-': zoomOut,
    '0': fit,
    ArrowLeft: () => pan(120, 0),
    ArrowRight: () => pan(-120, 0),
    ArrowUp: () => pan(0, 120),
    ArrowDown: () => pan(0, -120)
  }

  return (
    <div className="relative h-full overflow-hidden">
      <svg
        ref={svg}
        role="group"
        aria-label={label}
        tabIndex={0}
        className={`bg-page size-full touch-none outline-none select-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onKeyDown={(event) => {
          const action = keys[event.key]
          if (!action || event.ctrlKey || event.altKey) return
          event.preventDefault()
          action()
        }}
        {...handlers}
      >
        <defs>
          <clipPath id="round-photo" clipPathUnits="objectBoundingBox">
            <circle cx={0.5} cy={0.5} r={0.5} />
          </clipPath>
        </defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.scale})`}>
          {draw(view.scale, area)}
        </g>
      </svg>
      {controls && <div className="pointer-events-none absolute top-4 right-4 left-4 flex *:pointer-events-auto">{controls}</div>}
      <div className="bg-panel border-line absolute right-4 bottom-4 flex items-center rounded-xl border p-1 shadow-md">
        <Button look="quiet" aria-label="Zoom out" title="Zoom out (−)" onClick={zoomOut}>
          <Minus size={16} />
        </Button>
        <span className="text-muted w-11 text-center text-xs tabular-nums">{view.scale < 0.01 ? '<1' : Math.round(view.scale * 100)}%</span>
        <Button look="quiet" aria-label="Zoom in" title="Zoom in (+)" onClick={zoomIn}>
          <Plus size={16} />
        </Button>
        <Button look="quiet" title="Fit to screen (0)" onClick={fit}>
          <Maximize size={15} /> <span className="max-sm:sr-only">Fit to screen</span>
        </Button>
        <Button look="quiet" title="Go back to the focus person" onClick={centre}>
          <Crosshair size={15} /> <span className="max-sm:sr-only">Centre</span>
        </Button>
        {!IS_VIEWER && printable && (
          <Button look="quiet" title="Export or print this chart" onClick={() => setExporting(true)}>
            <Printer size={15} /> Export
          </Button>
        )}
      </div>
      {legend}
      {!IS_VIEWER && exporting && printable && <ExportDialog printable={printable} onClose={() => setExporting(false)} />}
    </div>
  )
}
