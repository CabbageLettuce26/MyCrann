import type { Bounds } from '../layout/types'

/** Works out where everything goes on paper. All sizes are in millimetres unless they say otherwise. */

export interface Size {
  width: number
  height: number
}

/** Upright sizes. */
export const PAPERS: Record<string, Size> = {
  A4: { width: 210, height: 297 },
  A3: { width: 297, height: 420 },
  A2: { width: 420, height: 594 },
  Letter: { width: 215.9, height: 279.4 },
  Legal: { width: 215.9, height: 355.6 },
  Tabloid: { width: 279.4, height: 431.8 }
}

export const CUSTOM_MIN = 80
/** A PDF page can be 200 inches at most. */
export const CUSTOM_MAX = 5000
export const MAX_PAGES = 200

/** One screen pixel. */
export const PIXEL = 25.4 / 96
/** The largest a chart is drawn on one page, so that three people do not fill an A2 sheet. */
const MAX_SCALE = 0.45
/** Space around the chart on a poster, in pixels, so that the outer borders are not trimmed. */
const EDGE = 6
/** Strip repeated on neighbouring pages, for lining them up. */
export const OVERLAP = 10
/** Most printers cannot print right to the edge. */
export const PAGE_MARGIN = 10

export interface PlanOptions {
  /** 'free' has no paper: the sheet is as large as the chart. */
  layout: 'free' | 'single' | 'tiled'
  /** Already turned the right way round. */
  paper: Size
  /** How many pages wide a tiled poster is. */
  across: number
  title: boolean
  subtitle: boolean
  footer: boolean
}

export interface Tile {
  column: number
  row: number
  /** The part of the sheet on this page. */
  x: number
  y: number
  width: number
  height: number
}

export interface Plan {
  layout: PlanOptions['layout']
  sheet: Size
  /** What comes out of the printer. The same as the sheet unless it is tiled. */
  page: Size
  margin: number
  tiles: Tile[]
  columns: number
  rows: number
  /** Millimetres per pixel of the chart. */
  scale: number
  /** Where the chart's own 0, 0 goes. */
  origin: { x: number; y: number }
  /** Text sizes and baselines. */
  title: { size: number; y: number }
  subtitle: { size: number; y: number }
  footer: { size: number; y: number }
  /** Widest that text can be. */
  textWidth: number
}

export function planSheet(bounds: Bounds, { layout, paper, across, ...has }: PlanOptions): Plan {
  const chart = { width: bounds.right - bounds.left, height: bounds.bottom - bounds.top }
  const printable = { width: paper.width - PAGE_MARGIN * 2, height: paper.height - PAGE_MARGIN * 2 }
  const poster = across * printable.width - (across - 1) * OVERLAP

  // Titles grow with the paper.
  const size = layout === 'free' ? 1 : layout === 'single' ? Math.min(paper.width, paper.height) / 210 : Math.min(4, poster / 190)
  const margin = layout === 'tiled' ? 0 : 10 * size
  const header = (has.title ? 9 * size : 0) + (has.subtitle ? 6 * size : 0) + (has.title || has.subtitle ? 4 * size : 0)
  const footer = has.footer ? 8 * size : 0

  let sheet: Size
  let scale: number
  let rows = 1
  if (layout === 'free') {
    scale = PIXEL
    sheet = {
      width: Math.max(chart.width * scale, 120) + margin * 2,
      height: chart.height * scale + header + footer + margin * 2
    }
  } else if (layout === 'single') {
    sheet = paper
    const room = { width: paper.width - margin * 2, height: paper.height - margin * 2 - header - footer }
    scale = Math.min(room.width / chart.width, room.height / chart.height, MAX_SCALE)
  } else {
    scale = poster / (chart.width + EDGE * 2)
    const needed = (chart.height + EDGE * 2) * scale + header + footer
    rows = Math.max(1, Math.ceil((needed - OVERLAP) / (printable.height - OVERLAP) - 1e-9))
    sheet = { width: poster, height: rows * printable.height - (rows - 1) * OVERLAP }
  }

  const spare = sheet.height - margin * 2 - header - footer - chart.height * scale
  const columns = layout === 'tiled' ? across : 1
  const tiles: Tile[] = []
  // More than this is refused, so there is no need to list them.
  for (let row = 0; row < rows && tiles.length <= MAX_PAGES; row++) {
    for (let column = 0; column < columns; column++) {
      const area = layout === 'tiled' ? printable : sheet
      tiles.push({ column, row, x: column * (area.width - OVERLAP), y: row * (area.height - OVERLAP), ...area })
    }
  }
  return {
    layout,
    sheet,
    page: layout === 'tiled' ? paper : sheet,
    margin: layout === 'tiled' ? PAGE_MARGIN : 0,
    tiles,
    columns,
    rows,
    scale,
    origin: {
      x: sheet.width / 2 - ((bounds.left + bounds.right) / 2) * scale,
      y: margin + header + spare / 2 - bounds.top * scale
    },
    title: { size: 7 * size, y: margin + 6.5 * size },
    subtitle: { size: 4.2 * size, y: margin + (has.title ? 9 * size : 0) + 4.5 * size },
    footer: { size: 3 * size, y: sheet.height - margin - 1 * size },
    textWidth: sheet.width - margin * 2
  }
}

/** Size in points that a chart's text comes out at. */
export const printedPoints = (plan: Plan, pixels: number): number => (pixels * plan.scale * 72) / 25.4

/** Numbers generations from the top down, or from the focus person back when the chart is only ancestors. */
export function generationNumbers(generations: number[]): (generation: number) => number {
  const top = Math.min(...generations)
  const bottom = Math.max(...generations)
  return bottom <= 0 ? (g) => 1 - g : (g) => g - top + 1
}
