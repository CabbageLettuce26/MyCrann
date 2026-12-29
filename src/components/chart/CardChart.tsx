import { memo, useMemo, type ReactNode } from 'react'
import { CARD_HEIGHT, CARD_WIDTH, type Bounds, type ChartLayout, type ChartLine } from '../../core/layout/types'
import { STATUS_NAMES } from '../../core/model/labels'
import type { Tree, Union, UnionStatus } from '../../core/model/types'
import { useTree } from '../../store/tree'
import { useUi } from '../../store/ui'
import { generationNumbers } from '../../core/print/plan'
import { IS_VIEWER } from '../../viewer/mode'
import { ChartCanvas } from './ChartCanvas'
import { roundedPath } from './drawing'
import { PersonCard } from './PersonCard'

const SIMPLE_BELOW = 0.28
/** Below this a card is too small to click, so the chart is drawn as a few large shapes. */
const FAR_BELOW = 0.1

/** Any chart made of person cards. */
export function CardChart({ layout, centreKey, label, anchor, legend = true, children }: {
  layout: ChartLayout
  centreKey: string
  label: string
  anchor?: [number, number]
  legend?: boolean
  children?: ReactNode
}) {
  const tree = useTree((s) => s.history.tree)
  const printable = useMemo(
    () => ({
      title: label,
      bounds: layout.bounds,
      personIds: layout.nodes.flatMap((n) => n.personId ?? []),
      nameSize: 14,
      draw: (shown: Tree, numbers: boolean) => (
        <ChartContent layout={layout} tree={shown} simple={false} numbers={numbers} left={-Infinity} top={-Infinity} right={Infinity} bottom={Infinity} />
      )
    }),
    [layout, label]
  )
  return (
    <ChartCanvas
      printable={printable}
      bounds={layout.bounds}
      centreKey={centreKey}
      label={label}
      anchor={anchor}
      controls={children}
      legend={legend && <Legend />}
      draw={(scale, area) =>
        scale < FAR_BELOW ? (
          <FarContent layout={layout} tree={tree} />
        ) : (
          <ChartContent layout={layout} tree={tree} simple={scale < SIMPLE_BELOW} {...area} />
        )
      }
    />
  )
}

interface ContentProps extends Bounds {
  layout: ChartLayout
  tree: Tree
  simple: boolean
  /** Shows which generation each card belongs to. */
  numbers?: boolean
}

const ChartContent = memo(function ChartContent({ layout, tree, simple, numbers, left, top, right, bottom }: ContentProps) {
  const { focusOn, openMenu } = useUi()
  const numberOf = useMemo(() => generationNumbers(layout.nodes.map((n) => n.generation)), [layout])
  const visible = useMemo(
    () =>
      layout.nodes.filter(
        ({ x, y }) =>
          x + CARD_WIDTH / 2 > left && x - CARD_WIDTH / 2 < right && y + CARD_HEIGHT / 2 > top && y - CARD_HEIGHT / 2 < bottom
      ),
    [layout, left, top, right, bottom]
  )
  const lines = useMemo(
    () =>
      layout.lines.filter(({ points }) => {
        const xs = points.map((p) => p[0])
        const ys = points.map((p) => p[1])
        return Math.max(...xs) > left && Math.min(...xs) < right && Math.max(...ys) > top && Math.min(...ys) < bottom
      }),
    [layout, left, top, right, bottom]
  )
  return (
    <>
      <ChartLines lines={lines} tree={tree} />
      {visible.map((node) => {
        const person = node.personId ? tree.persons[node.personId] : undefined
        return (
          <PersonCard
            key={node.key}
            node={node}
            person={person}
            photo={person?.profileMediaId ? tree.media[person.profileMediaId] : undefined}
            isHome={person !== undefined && tree.info.tree.homePersonId === person.id}
            simple={simple}
            number={numbers ? numberOf(node.generation) : undefined}
            onFocus={focusOn}
            onMenu={openMenu}
          />
        )
      })}
    </>
  )
})

const FAR_COLOURS = { male: 'fill-male', female: 'fill-female', other: 'fill-neutral', unknown: 'fill-neutral' }

const FarContent = memo(function FarContent({ layout, tree }: { layout: ChartLayout; tree: Tree }) {
  const { cards, couples, children, focus } = useMemo(() => {
    const cards: Record<string, string> = {}
    for (const { personId, x, y } of layout.nodes) {
      const gender = (personId && tree.persons[personId]?.gender) || 'unknown'
      cards[gender] = `${cards[gender] ?? ''}M${x - CARD_WIDTH / 2} ${y - CARD_HEIGHT / 2}h${CARD_WIDTH}v${CARD_HEIGHT}h${-CARD_WIDTH}Z`
    }
    const path = (kind: ChartLine['kind']) =>
      layout.lines
        .filter((line) => line.kind === kind)
        .map(({ points }) => `M${points.map((p) => p.join(' ')).join('L')}`)
        .join('')
    return { cards, couples: path('couple'), children: path('child'), focus: layout.nodes.find((n) => n.isFocus) }
  }, [layout, tree.persons])
  // Lines keep their thickness on screen, or they would vanish.
  const line = { fill: 'none', vectorEffect: 'non-scaling-stroke', strokeWidth: 0.7 } as const
  return (
    <g data-far-cards={layout.nodes.length}>
      <path d={children} className="stroke-muted" {...line} />
      <path d={couples} className="stroke-accent" {...line} />
      {Object.entries(cards).map(([gender, d]) => (
        <path key={gender} d={d} className={FAR_COLOURS[gender as keyof typeof FAR_COLOURS]} />
      ))}
      {focus && (
        <rect
          x={focus.x - CARD_WIDTH / 2}
          y={focus.y - CARD_HEIGHT / 2}
          width={CARD_WIDTH}
          height={CARD_HEIGHT}
          className="fill-accent stroke-accent"
          strokeWidth={6}
          vectorEffect="non-scaling-stroke"
        />
      )}
    </g>
  )
})

export const COUPLE_LINE: Record<UnionStatus, { className: string; strokeDasharray?: string }> = {
  married: { className: 'stroke-accent' },
  unknown: { className: 'stroke-accent' },
  partners: { className: 'stroke-accent', strokeDasharray: '1.5 6' },
  separated: { className: 'stroke-danger', strokeDasharray: '7 5' },
  divorced: { className: 'stroke-danger', strokeDasharray: '7 5' }
}

const ChartLines = memo(function ChartLines({ lines, tree }: { lines: ChartLine[]; tree: Tree }) {
  return lines.map((line) => <Line key={line.key} line={line} union={tree.unions[line.unionId]} />)
})

const Line = memo(function Line({ line, union }: { line: ChartLine; union: Union | undefined }) {
  if (line.kind === 'child') {
    const other = line.relation !== 'biological' && line.relation !== 'unknown'
    return (
      <path
        d={roundedPath(line.points)}
        fill="none"
        strokeWidth={1.6}
        strokeDasharray={other ? '3 4' : undefined}
        className="stroke-muted animate-fade"
      />
    )
  }
  const ended = line.status === 'divorced' || line.status === 'separated'
  return (
    <g className="animate-fade">
      <title>
        {union &&
          [STATUS_NAMES[line.status], union.marriageDate && `Married ${union.marriageDate}`, ended && union.endDate && `Ended ${union.endDate}`]
            .filter(Boolean)
            .join('\n')}
      </title>
      {/* Wide and invisible, so the line is easy to point at. */}
      <path d={roundedPath(line.points)} fill="none" stroke="transparent" strokeWidth={16} />
      <path d={roundedPath(line.points)} fill="none" strokeWidth={2.4} strokeLinecap="round" {...COUPLE_LINE[line.status]} />
      {ended && <EndMark line={line} strokes={line.status === 'divorced' ? 2 : 1} />}
    </g>
  )
})

/** One slash for separated and two for divorced, as on standard family diagrams. */
function EndMark({ line, strokes }: { line: ChartLine; strokes: number }) {
  // The middle stretch of the line is always the level one.
  const index = Math.floor((line.points.length - 1) / 2)
  const [a, b] = [line.points[index]!, line.points[index + 1]!]
  // A quarter of the way along, clear of the line down to the children.
  const [x, y] = [a[0] + (b[0] - a[0]) / 4, a[1] + (b[1] - a[1]) / 4]
  return <EndStrokes x={x} y={y} angle={a[0] === b[0] ? 90 : 0} count={strokes} />
}

/** Slashes across a line that runs at the given angle. */
export function EndStrokes({ x, y, angle, count }: { x: number; y: number; angle: number; count: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`} strokeWidth={2.4} strokeLinecap="round" className="stroke-danger">
      {Array.from({ length: count }, (_, i) => {
        const left = (i - (count - 1) / 2) * 6
        return <path key={i} d={`M${left - 4} 9L${left + 4} -9`} />
      })}
    </g>
  )
}

export function Legend({ children = true }: { children?: boolean }) {
  const items = [
    ['Married', 'married', 0],
    ['Unmarried', 'partners', 0],
    ['Separated', 'separated', 1],
    ['Divorced', 'divorced', 2]
  ] as const
  return (
    <div className="bg-panel/90 border-line text-muted absolute bottom-4 left-4 rounded-xl border px-3.5 py-2 text-xs max-lg:hidden">
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {items.map(([name, status, strokes]) => (
          <li key={name} className="flex items-center gap-1.5">
            <svg width={34} height={18} aria-hidden>
              <path d="M2 9H32" strokeWidth={2.4} strokeLinecap="round" {...COUPLE_LINE[status]} />
              {Array.from({ length: strokes }, (_, i) => (
                <path key={i} d={`M${10 + i * 6} 16l6-14`} strokeWidth={2} strokeLinecap="round" className="stroke-danger" />
              ))}
            </svg>
            {name}
          </li>
        ))}
        {children && (
          <li className="flex items-center gap-1.5">
            <svg width={34} height={18} aria-hidden>
              <path d="M2 9H32" strokeWidth={1.6} strokeDasharray="3 4" className="stroke-muted" />
            </svg>
            Adopted, step or foster child
          </li>
        )}
      </ul>
      <p className="mt-1">{IS_VIEWER ? 'Click a person to see more.' : 'Right-click a person for options. Double-click to focus on them.'}</p>
    </div>
  )
}
