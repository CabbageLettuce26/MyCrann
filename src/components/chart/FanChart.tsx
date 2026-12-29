import { memo, useMemo, type ReactNode } from 'react'
import type { FanLayout, FanSector } from '../../core/layout/fan'
import { fullName } from '../../core/model/edits'
import { lifespan } from '../../core/model/family'
import type { Media, Person, Tree } from '../../core/model/types'
import { useTree } from '../../store/tree'
import { useUi } from '../../store/ui'
import { mediaUrl } from '../Avatar'
import { COUPLE_LINE, EndStrokes, Legend } from './CardChart'
import { ChartCanvas } from './ChartCanvas'
import { fitText } from './drawing'
import { FONT, personProps } from './PersonCard'

const BRANCHES = ['fill-branch-0', 'fill-branch-1', 'fill-branch-2', 'fill-branch-3']

export function FanChart({ layout, person, label, children }: {
  layout: FanLayout
  person: Person
  label: string
  children: ReactNode
}) {
  const tree = useTree((s) => s.history.tree)
  const printable = useMemo(
    () => ({
      title: label,
      bounds: layout.bounds,
      personIds: [person.id],
      draw: (shown: Tree, numbers: boolean) => <FanContent layout={layout} person={shown.persons[person.id]!} tree={shown} numbers={numbers} />
    }),
    [layout, label, person.id]
  )
  return (
    <ChartCanvas
      printable={printable}
      bounds={layout.bounds}
      centreKey={person.id}
      label={label}
      controls={children}
      legend={<Legend children={false} />}
      draw={() => <FanContent layout={layout} person={person} tree={tree} />}
    />
  )
}

const FanContent = memo(function FanContent({ layout, person, tree, numbers }: {
  layout: FanLayout
  person: Person
  tree: Tree
  numbers?: boolean
}) {
  const photo = person.profileMediaId ? tree.media[person.profileMediaId] : undefined
  return (
    <>
      {layout.sectors.map((sector) => (
        <Sector key={sector.key} sector={sector} person={sector.personId ? tree.persons[sector.personId] : undefined} />
      ))}
      {layout.couples.map(({ key, status, angle, inner, outer }) => {
        const [from, to] = [point(angle, inner + 5), point(angle, outer - 5)]
        const [x, y] = point(angle, (inner + outer) / 2)
        const count = { divorced: 2, separated: 1, married: 0, partners: 0, unknown: 0 }[status]
        return (
          <g key={key} pointerEvents="none">
            <path d={`M${from.join(' ')}L${to.join(' ')}`} strokeWidth={2.4} strokeLinecap="round" {...COUPLE_LINE[status]} />
            {count > 0 && <EndStrokes x={x} y={y} angle={angle - 90} count={count} />}
          </g>
        )
      })}
      <Centre person={person} photo={photo} radius={layout.centre} />
      {numbers && <RingNumbers layout={layout} />}
    </>
  )
})

/** A number on the first edge of each ring, counting the person in the middle as 1. */
function RingNumbers({ layout }: { layout: FanLayout }) {
  const rings = new Map(layout.sectors.map((s) => [s.generation, s]))
  return [...rings].map(([generation, { inner, outer }]) => {
    const edge = Math.min(...layout.sectors.map((s) => s.start))
    const [x, y] = point(edge, (inner + outer) / 2)
    return (
      <g key={generation} transform={`translate(${x} ${y})`}>
        <circle r={11} className="fill-panel stroke-line" />
        <text y={4} textAnchor="middle" fontSize={12} fontWeight={600} fontFamily={FONT} className="fill-ink">
          {generation + 1}
        </text>
      </g>
    )
  })
}

const Centre = memo(function Centre({ person, photo, radius }: { person: Person; photo: Media | undefined; radius: number }) {
  const { focusOn, openMenu } = useUi()
  const lines = nameLines(person)
  const top = photo ? 22 : lines.length === 2 ? -10 : 0
  return (
    <g className="card group cursor-pointer outline-none" {...personProps(person, true, focusOn, openMenu)}>
      <title>{`${fullName(person)}\n${lifespan(person)}`}</title>
      <circle r={radius - 3} strokeWidth={3} className="fill-panel stroke-accent" />
      {photo && (
        <image href={mediaUrl(photo)} x={-29} y={-68} width={58} height={58} preserveAspectRatio="xMidYMid slice" clipPath="url(#round-photo)" />
      )}
      {lines.map((line, index) => (
        <text key={index} y={top + index * 18} textAnchor="middle" fontSize={15} fontWeight={600} fontFamily={FONT} className="fill-ink">
          {fitText(line, radius * 1.65, `600 15px ${FONT}`)}
        </text>
      ))}
      <text y={top + lines.length * 18} textAnchor="middle" fontSize={12} fontFamily={FONT} className="fill-muted">
        {lifespan(person)}
      </text>
    </g>
  )
})

const Sector = memo(function Sector({ sector, person }: { sector: FanSector; person: Person | undefined }) {
  const { focusOn, openMenu } = useUi()
  const shape = sectorPath(sector)
  if (!person) return <path d={shape} strokeDasharray="4 5" className="fill-page stroke-line" />

  const { start, end, inner, outer, radialText } = sector
  const middle = (start + end) / 2
  const radius = (inner + outer) / 2
  const arc = ((end - start) * Math.PI * radius) / 180
  // Room along the text, and across it for more lines.
  const [length, height] = radialText ? [outer - inner - 14, arc] : [arc - 18, outer - inner]
  const [x, y] = point(middle, radius)
  // Text is turned so that it is never upside down.
  const angle = radialText ? middle + (middle < 0 ? 90 : -90) : middle + (Math.abs(middle) > 90 ? 180 : 0)

  const size = Math.min(14, height * 0.62)
  const years = lifespan(person)
  const names = height >= 54 ? nameLines(person) : [fullName(person)]
  const showYears = height >= 32
  const step = size * 1.25
  const first = (-(names.length + (showYears ? 1 : 0) - 1) * step) / 2 + size * 0.35

  return (
    <g className="group cursor-pointer outline-none" {...personProps(person, false, focusOn, openMenu)}>
      <title>{`${fullName(person)}\n${years}`}</title>
      <path
        d={shape}
        strokeWidth={1.5}
        className={`stroke-page group-hover:stroke-accent group-focus-visible:stroke-accent transition-[stroke] ${BRANCHES[sector.branch]}`}
      />
      <g transform={`translate(${x} ${y}) rotate(${angle})`} textAnchor="middle" fontFamily={FONT}>
        {names.map((line, index) => (
          <text key={index} y={first + index * step} fontSize={size} fontWeight={600} className="fill-ink">
            {fitText(line, length, `600 ${size}px ${FONT}`)}
          </text>
        ))}
        {showYears && (
          <text y={first + names.length * step} fontSize={size * 0.86} className="fill-ink" opacity={0.75}>
            {fitText(years, length, `${size * 0.86}px ${FONT}`)}
          </text>
        )}
      </g>
    </g>
  )
})

function nameLines(person: Person): string[] {
  const given = [person.firstName, person.middleName].filter(Boolean).join(' ')
  const family = [person.lastName, person.suffix].filter(Boolean).join(' ')
  const lines = [given, family].filter(Boolean)
  return lines.length ? lines : ['Unknown']
}

/** Degrees run clockwise from straight up. */
function point(degrees: number, radius: number): [number, number] {
  const radians = (degrees * Math.PI) / 180
  return [Math.sin(radians) * radius, -Math.cos(radians) * radius]
}

function sectorPath({ start, end, inner, outer }: FanSector): string {
  const large = end - start > 180 ? 1 : 0
  const at = (degrees: number, radius: number) => point(degrees, radius).join(' ')
  return `M${at(start, inner)}L${at(start, outer)}A${outer} ${outer} 0 ${large} 1 ${at(end, outer)}L${at(end, inner)}A${inner} ${inner} 0 ${large} 0 ${at(start, inner)}Z`
}
