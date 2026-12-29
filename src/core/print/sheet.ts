import { OVERLAP, PIXEL, type Plan, type Size } from './plan'

/** Builds the finished files as text: one SVG, or a web page with a sheet of paper per page. */

export interface SheetText {
  title: string
  subtitle: string
  footer: string
}

export interface Colours {
  page: string
  ink: string
  muted: string
}

export const PRINT_FONT = "'Segoe UI', system-ui, sans-serif"

export const escapeXml = (text: string): string =>
  text
    // These characters are not allowed in XML at all.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const round = (n: number) => Math.round(n * 1000) / 1000

/** The title, chart and footer, placed on the sheet. */
export function sheetMarkup(plan: Plan, chart: string, text: SheetText, colours: Colours): string {
  const line = (value: string, { size, y }: { size: number; y: number }, colour: string, weight: number) =>
    value &&
    `<text x="${round(plan.sheet.width / 2)}" y="${round(y)}" text-anchor="middle" font-family="${PRINT_FONT}" font-size="${round(size)}" font-weight="${weight}" fill="${colour}">${escapeXml(value)}</text>`
  return [
    `<g transform="translate(${round(plan.origin.x)} ${round(plan.origin.y)}) scale(${plan.scale})">${chart}</g>`,
    line(text.title, plan.title, colours.ink, 600),
    line(text.subtitle, plan.subtitle, colours.muted, 400),
    line(text.footer, plan.footer, colours.muted, 400)
  ].join('')
}

/** The whole sheet as one picture. */
export function sheetSvg(plan: Plan, markup: string, colours: Colours, pixelsPerMm = 1 / PIXEL): string {
  const { width, height } = plan.sheet
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${round(width * pixelsPerMm)}" height="${round(height * pixelsPerMm)}" viewBox="0 0 ${round(width)} ${round(height)}"><rect width="100%" height="100%" fill="${colours.page}"/>${markup}</svg>`
}

/** A page for every sheet of paper, ready to print or turn into a PDF. */
export function pagesHtml(plan: Plan, markup: string, colours: Colours, name: string): string {
  const { page, margin, tiles } = plan
  const pages = tiles.map((tile, index) => {
    const box = `x="${margin}" y="${margin}" width="${round(tile.width)}" height="${round(tile.height)}"`
    return `<div><svg viewBox="0 0 ${page.width} ${page.height}"><rect width="100%" height="100%" fill="${colours.page}"/><svg ${box} viewBox="${round(tile.x)} ${round(tile.y)} ${round(tile.width)} ${round(tile.height)}"><use href="#sheet"/></svg>${plan.layout === 'tiled' ? guides(plan, index) : ''}</svg></div>`
  })
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeXml(name)}</title><style>
@page { size: ${page.width}mm ${page.height}mm; margin: 0 }
* { margin: 0; padding: 0; print-color-adjust: exact }
div { width: ${page.width}mm; height: ${page.height}mm; overflow: hidden; break-inside: avoid }
div + div { break-before: page }
div > svg { display: block; width: 100%; height: 100% }
</style></head><body><svg width="0" height="0" style="position:absolute"><defs><g id="sheet">${markup}</g></defs></svg>${pages.join('')}</body></html>`
}

/** Faint lines showing where to cut, and marks showing where the page before should land. */
function guides({ margin, tiles, columns, rows }: Plan, index: number): string {
  const { column, row, width, height } = tiles[index]!
  const [left, top, right, bottom] = [margin, margin, margin + width, margin + height]
  const marks: string[] = []
  const cut = (d: string) => marks.push(`<path d="${d}" stroke-dasharray="2 2"/>`)
  const tick = (d: string) => marks.push(`<path d="${d}"/>`)
  if (column < columns - 1) cut(`M${right} 0V${bottom + margin}`)
  if (row < rows - 1) cut(`M0 ${bottom}H${right + margin}`)
  if (column > 0) tick(`M${left + OVERLAP} ${top - 5}v4M${left + OVERLAP} ${bottom + 1}v4`)
  if (row > 0) tick(`M${left - 5} ${top + OVERLAP}h4M${right + 1} ${top + OVERLAP}h4`)
  const label = `Page ${index + 1} of ${tiles.length}: row ${row + 1}, column ${column + 1}`
  return `<g fill="none" stroke="#999" stroke-width="0.2">${marks.join('')}</g><text x="${left + 14}" y="${bottom + 5.5}" font-family="${PRINT_FONT}" font-size="2.6" fill="#999">${label}</text>`
}

export const turned = ({ width, height }: Size, landscape: boolean): Size =>
  landscape === width >= height ? { width, height } : { width: height, height: width }
