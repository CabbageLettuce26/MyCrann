import type { Point } from '../../core/layout/types'

const CORNER = 8

/** An SVG path through the points, with rounded corners. */
export function roundedPath(points: Point[]): string {
  return points
    .map(([x, y], i) => {
      const [before, after] = [points[i - 1], points[i + 1]]
      if (!before) return `M${x} ${y}`
      if (!after) return `L${x} ${y}`
      const start = towards([x, y], before)
      const end = towards([x, y], after)
      return `L${start.join(' ')}Q${x} ${y} ${end.join(' ')}`
    })
    .join('')
}

/** A point just short of the corner, on the way to the next one. */
function towards([x, y]: Point, [tx, ty]: Point): Point {
  const length = Math.abs(tx - x) + Math.abs(ty - y)
  const part = Math.min(CORNER, length / 2) / length
  return [x + (tx - x) * part, y + (ty - y) * part]
}

const context = document.createElement('canvas').getContext('2d')!
const cache = new Map<string, string>()

/** Shortens text to fit, because SVG text cannot do it by itself. */
export function fitText(text: string, width: number, font: string): string {
  const key = `${font}|${width}|${text}`
  let fitted = cache.get(key)
  if (fitted === undefined) {
    context.font = font
    fitted = text
    while (fitted && context.measureText(fitted).width > width) {
      fitted = `${fitted.replace(/…$/, '').slice(0, -1).trimEnd()}…`
      if (fitted === '…') break
    }
    if (cache.size > 20_000) cache.clear()
    cache.set(key, fitted)
  }
  return fitted
}
