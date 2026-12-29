import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import type { Id, Tree } from '../../core/model/types'
import { CUSTOM_MAX, CUSTOM_MIN, MAX_PAGES, PAPERS, PIXEL, planSheet, printedPoints, type Plan } from '../../core/print/plan'
import { PRINT_FONT, pagesHtml, sheetMarkup, sheetSvg, turned, type Colours } from '../../core/print/sheet'
import { hideLiving } from '../../core/privacy'
import type { Bounds } from '../../core/layout/types'
import { messageOf, useTree } from '../../store/tree'
import { fitText } from '../chart/drawing'
import { Button, Dialog, Select, TextField } from '../ui'
import { captureChart, photoCopies } from './capture'
import { canDraw, drawPicture } from './picture'

/** What a chart hands over to be printed. */
export interface Printable {
  title: string
  bounds: Bounds
  personIds: Id[]
  /** Size of the names on the chart, in pixels. Left out where it varies. */
  nameSize?: number
  /** Draws the whole chart, with generation numbers if asked. */
  draw(tree: Tree, numbers: boolean): ReactNode
}

const FORMATS = {
  page: 'PDF or print: one page',
  tiled: 'PDF or print: several pages to join',
  png: 'PNG picture',
  jpeg: 'JPEG picture',
  svg: 'SVG drawing'
}
const QUALITIES = { '1': 'Screen size (1x)', '2': 'Double size (2x)', '300': 'On paper, 300 DPI' }

const DEFAULTS = {
  format: 'page' as keyof typeof FORMATS,
  quality: '2' as keyof typeof QUALITIES,
  paper: 'A4',
  direction: 'auto' as 'auto' | 'portrait' | 'landscape',
  customWidth: '900',
  customHeight: '600',
  across: '3',
  theme: 'white' as 'white' | 'current',
  numbers: false,
  hideLiving: true,
  date: true
}

const WHITE = { colorScheme: 'light', '--color-page': '#ffffff' } as CSSProperties

export function ExportDialog({ printable, onClose }: { printable: Printable; onClose: () => void }) {
  const tree = useTree((s) => s.history.tree)
  const saved = useTree((s) => s.settings.export) as Partial<typeof DEFAULTS> | undefined
  const setSetting = useTree((s) => s.setSetting)
  const choices = { ...DEFAULTS, ...saved }
  const set = (change: Partial<typeof DEFAULTS>) => setSetting('export', { ...choices, ...change })
  const [title, setTitle] = useState(printable.title)
  const [subtitle, setSubtitle] = useState('')
  const [busy, setBusy] = useState('')

  // Drawing thousands of people takes seconds, so the window is shown first.
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), 50)
    return () => clearTimeout(timer)
  }, [])
  const source = useRef<SVGSVGElement>(null)
  const chart = useCapture(shown, source, printable, tree, choices)

  const isPicture = choices.format === 'png' || choices.format === 'jpeg'
  const onPaper = choices.format === 'page' || choices.format === 'tiled' || (isPicture && choices.quality === '300')
  const { left, right, top, bottom } = printable.bounds
  const custom = { width: Number(choices.customWidth), height: Number(choices.customHeight) }
  const isCustom = choices.paper === 'custom'
  const badCustom = onPaper && isCustom && Object.values(custom).some((n) => !(n >= CUSTOM_MIN && n <= CUSTOM_MAX))
  const landscape = choices.direction === 'auto' ? right - left > bottom - top : choices.direction === 'landscape'
  const across = Math.min(20, Math.max(1, Math.round(Number(choices.across)) || 1))

  const plan = useMemo(
    () =>
      planSheet(printable.bounds, {
        layout: !onPaper ? 'free' : choices.format === 'tiled' ? 'tiled' : 'single',
        // A custom size is used exactly as typed.
        paper: isCustom ? (badCustom ? PAPERS.A4! : custom) : turned(PAPERS[choices.paper] ?? PAPERS.A4!, landscape),
        across,
        title: title.trim() !== '',
        subtitle: subtitle.trim() !== '',
        footer: choices.date
      }),
    [printable, onPaper, choices.format, choices.paper, custom.width, custom.height, badCustom, landscape, across, title, subtitle, choices.date]
  )

  const markup = useMemo(() => {
    if (!chart) return null
    const fit = (text: string, size: number, weight: string) => fitText(text.trim(), plan.textWidth * 10, `${weight}${size * 10}px ${PRINT_FONT}`)
    return sheetMarkup(
      plan,
      chart.markup,
      {
        title: fit(title, plan.title.size, '600 '),
        subtitle: fit(subtitle, plan.subtitle.size, ''),
        footer: choices.date ? `${new Date().toLocaleDateString(undefined, { dateStyle: 'long' })}` : ''
      },
      chart.colours
    )
  }, [chart, plan, title, subtitle, choices.date])

  const pictureScale = choices.quality === '300' ? 300 / 25.4 : Number(choices.quality) / PIXEL
  const pixels = { width: Math.round(plan.sheet.width * pictureScale), height: Math.round(plan.sheet.height * pictureScale) }
  const tooLarge = isPicture && !canDraw(pixels.width, pixels.height)
  const tooMany = plan.tiles.length > MAX_PAGES
  const points = printable.nameSize && onPaper ? printedPoints(plan, printable.nameSize) : null
  const problem = badCustom
    ? `Paper must be from ${CUSTOM_MIN} to ${CUSTOM_MAX} mm each way.`
    : tooMany
      ? `That would take more than ${MAX_PAGES} pages. Choose fewer pages wide.`
      : tooLarge
        ? 'That picture would be too large. Choose a smaller size, or use SVG or PDF.'
        : ''
  const ready = markup !== null && chart !== null && !problem && !busy

  const run = async (message: string, job: () => Promise<string | null | void>) => {
    setBusy(message)
    try {
      // Lets the message appear before the hard work starts.
      await new Promise((done) => setTimeout(done, 30))
      const path = await job()
      if (path) {
        useTree.setState({ notice: `Saved to ${path}.`, error: null })
        onClose()
      }
    } catch (error) {
      useTree.setState({ error: messageOf(error) })
    } finally {
      setBusy('')
    }
  }
  const name = title.trim() || printable.title
  const html = () => pagesHtml(plan, markup!, chart!.colours, name)
  const save = () =>
    run('Saving…', async () => {
      if (choices.format === 'page' || choices.format === 'tiled') return window.desktop.savePdf(name, html())
      if (choices.format === 'svg') return window.desktop.saveFile(name, 'svg', sheetSvg(plan, markup!, chart!.colours))
      const type = choices.format as 'png' | 'jpeg'
      const svg = sheetSvg(plan, markup!, chart!.colours, pictureScale)
      const dpi = choices.quality === '300' ? 300 : 96 * Number(choices.quality)
      return window.desktop.saveFile(name, type === 'png' ? 'png' : 'jpg', await drawPicture(svg, pixels.width, pixels.height, type, dpi))
    })
  const print = () => run('Opening the print window…', () => window.desktop.print(html(), { ...plan.page, name: isCustom ? null : choices.paper }).then(() => undefined))

  return (
    <Dialog title="Export or print" size="full" onClose={() => !busy && onClose()}>
      <div className="flex min-h-0 flex-1">
        <div className="border-line flex w-80 shrink-0 flex-col gap-4 overflow-y-auto border-r px-6 pb-5">
          <Select label="Save as" value={choices.format} onValue={(format) => set({ format })} options={FORMATS} />
          {isPicture && <Select label="Size" value={choices.quality} onValue={(quality) => set({ quality })} options={Object.entries(QUALITIES) as [keyof typeof QUALITIES, string][]} />}
          {onPaper && (
            <>
              <Select
                label="Paper"
                value={choices.paper}
                onValue={(paper) => set({ paper })}
                options={[...Object.keys(PAPERS).map((p): [string, string] => [p, p]), ['custom', 'Custom size']]}
              />
              {isCustom ? (
                <div className="grid grid-cols-2 gap-3">
                  <TextField label="Width (mm)" type="number" value={choices.customWidth} onValue={(customWidth) => set({ customWidth })} />
                  <TextField label="Height (mm)" type="number" value={choices.customHeight} onValue={(customHeight) => set({ customHeight })} />
                </div>
              ) : (
                <Select
                  label="Direction"
                  value={choices.direction}
                  onValue={(direction) => set({ direction })}
                  options={{ auto: 'Whichever suits the chart', portrait: 'Portrait', landscape: 'Landscape' }}
                />
              )}
              {choices.format === 'tiled' && (
                <TextField label="Pages wide" type="number" min={1} max={20} value={choices.across} onValue={(value) => set({ across: value })} />
              )}
            </>
          )}
          <TextField label="Title" value={title} onValue={setTitle} />
          <TextField label="Subtitle" value={subtitle} onValue={setSubtitle} />
          <Select label="Colours" value={choices.theme} onValue={(theme) => set({ theme })} options={{ white: 'White, best for printing', current: 'Same as on screen' }} />
          <Tick label="Hide living people’s details" checked={choices.hideLiving} onValue={(value) => set({ hideLiving: value })} />
          <Tick label="Number the generations" checked={choices.numbers} onValue={(numbers) => set({ numbers })} />
          <Tick label="Date at the bottom" checked={choices.date} onValue={(date) => set({ date })} />
        </div>
        <Preview plan={plan} svg={markup !== null && chart && !problem ? sheetSvg(plan, markup, chart.colours) : null} />
      </div>
      <footer className="border-line flex items-center gap-2 border-t px-6 py-4">
        <p role="status" className={`mr-auto ${problem ? 'text-danger' : 'text-muted'}`}>
          {busy || problem || describe(plan, onPaper, isPicture ? pixels : null, points)}
        </p>
        <Button disabled={!!busy} onClick={onClose}>
          Cancel
        </Button>
        {onPaper && !isPicture && (
          <Button disabled={!ready} onClick={() => void print()}>
            Print
          </Button>
        )}
        <Button look="primary" disabled={!ready} onClick={() => void save()}>
          Save {{ page: 'PDF', tiled: 'PDF', png: 'PNG', jpeg: 'JPEG', svg: 'SVG' }[choices.format]}
        </Button>
      </footer>
      {shown && <Source ref={source} printable={printable} tree={tree} choices={choices} />}
    </Dialog>
  )
}

function describe(plan: Plan, onPaper: boolean, pixels: { width: number; height: number } | null, points: number | null): string {
  const parts: string[] = []
  if (plan.layout === 'tiled') {
    const { width, height } = plan.sheet
    parts.push(`${plan.tiles.length} ${plan.tiles.length === 1 ? 'page' : 'pages'}, making a poster ${Math.round(width / 10)} × ${Math.round(height / 10)} cm.`)
  } else if (onPaper) parts.push(`${Math.round(plan.page.width)} × ${Math.round(plan.page.height)} mm.`)
  if (pixels) parts.push(`${pixels.width.toLocaleString()} × ${pixels.height.toLocaleString()} pixels.`)
  if (points !== null) {
    parts.push(points < 1 ? 'Names will be far too small to read.' : `Names will be about ${points < 10 ? points.toFixed(1) : Math.round(points)} pt.`)
    if (points >= 1 && points < 5) parts.push('That is hard to read. Try larger paper or several pages.')
  }
  return parts.join(' ')
}

export function Tick({ label, checked, onValue }: { label: string; checked: boolean; onValue: (value: boolean) => void }) {
  return (
    <label className="flex items-center gap-2.5">
      <input type="checkbox" className="accent-accent size-4 shrink-0" checked={checked} onChange={(e) => onValue(e.target.checked)} />
      {label}
    </label>
  )
}

interface Captured {
  markup: string
  colours: Colours
}

type Look = Pick<typeof DEFAULTS, 'theme' | 'numbers' | 'hideLiving'>

/** The chart drawn off screen, in the colours it will be saved in. */
function Source({ ref, printable, tree, choices }: {
  ref: RefObject<SVGSVGElement | null>
  printable: Printable
  tree: Tree
  choices: Look
}) {
  const shown = useMemo(() => (choices.hideLiving ? hideLiving(tree) : tree), [tree, choices.hideLiving])
  return (
    <div aria-hidden inert className="bg-page pointer-events-none absolute -left-[9999px] size-0 overflow-hidden" style={choices.theme === 'white' ? WHITE : undefined}>
      <svg ref={ref}>
        <defs>
          <clipPath id="round-photo" clipPathUnits="objectBoundingBox">
            <circle cx={0.5} cy={0.5} r={0.5} />
          </clipPath>
        </defs>
        {printable.draw(shown, choices.numbers)}
      </svg>
    </div>
  )
}

/** Copies the off-screen chart whenever something about it changes. */
function useCapture(shown: boolean, source: RefObject<SVGSVGElement | null>, printable: Printable, tree: Tree, look: Look): Captured | null {
  const [captured, setCaptured] = useState<Captured | null>(null)
  useEffect(() => {
    if (!shown) return
    let current = true
    const capture = async () => {
      const photos = await photoCopies(tree, printable.personIds)
      if (!current || !source.current) return
      const byUrl = new Map([...photos].map(([id, copy]) => [`media://file/${tree.media[id]!.fileName}`, copy]))
      // A photo that could not be copied is left out, as a file cannot link to it.
      const markup = captureChart(source.current).replace(/href="(media:[^"]+)"/g, (_, url: string) => `href="${byUrl.get(url) ?? 'data:,'}"`)
      const style = (name: string) => {
        const probe = document.createElement('span')
        probe.style.color = `var(--color-${name})`
        source.current!.parentElement!.append(probe)
        const { color } = getComputedStyle(probe)
        probe.remove()
        return color
      }
      setCaptured({ markup, colours: { page: style('page'), ink: style('ink'), muted: style('muted') } })
    }
    capture().catch((error) => useTree.setState({ error: messageOf(error) }))
    return () => {
      current = false
    }
  }, [shown, source, printable, tree, look.theme, look.numbers, look.hideLiving])
  return captured
}

/** Shows the paper exactly as it will come out, with every page edge when there are several. */
function Preview({ plan, svg }: { plan: Plan; svg: string | null }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!svg) return setUrl('')
    const next = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [svg])
  const { width, height } = plan.sheet
  const percent = (part: number, whole: number) => `${(part / whole) * 100}%`
  return (
    <div className="bg-side @container-size flex min-w-0 flex-1 items-center justify-center p-6">
      {url ? (
        <div
          role="img"
          aria-label={`Preview, ${plan.tiles.length} ${plan.tiles.length === 1 ? 'page' : 'pages'}`}
          className="relative shadow-xl"
          style={{ aspectRatio: `${width} / ${height}`, width: `min(100cqw - 3rem, (100cqh - 3rem) * ${width / height})` }}
        >
          <img src={url} alt="" className="size-full" />
          {plan.layout === 'tiled' &&
            plan.tiles.map((tile, i) => (
              <span
                key={i}
                data-page={i + 1}
                className="absolute flex items-start justify-start border border-dashed border-[#c0392b]/70 p-1 text-[10px] leading-none font-semibold text-[#c0392b]"
                style={{
                  left: percent(tile.x, width),
                  top: percent(tile.y, height),
                  width: percent(tile.width, width),
                  height: percent(tile.height, height)
                }}
              >
                {i + 1}
              </span>
            ))}
        </div>
      ) : (
        <p className="text-muted">{svg === null ? 'Preparing the preview…' : ''}</p>
      )}
    </div>
  )
}
