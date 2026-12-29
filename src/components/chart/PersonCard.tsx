import { memo, type KeyboardEvent, type MouseEvent } from 'react'
import type { ChartNode } from '../../core/layout/types'
import { CARD_HEIGHT, CARD_WIDTH } from '../../core/layout/types'
import { fullName } from '../../core/model/edits'
import { lifespan } from '../../core/model/family'
import type { Id, Media, Person } from '../../core/model/types'
import { IS_VIEWER } from '../../viewer/mode'
import { mediaUrl } from '../Avatar'
import { fitText } from './drawing'

export const FONT = "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif"
const TINT = { male: 'fill-male', female: 'fill-female', other: 'fill-neutral', unknown: 'fill-neutral' }
const LEFT = -CARD_WIDTH / 2
const TOP = -CARD_HEIGHT / 2
const PHOTO = 46
const PHOTO_X = LEFT + 12
const TEXT_X = PHOTO_X + PHOTO + 10
const TEXT_WIDTH = CARD_WIDTH / 2 - TEXT_X - 12

interface Props {
  node: ChartNode
  person: Person | undefined
  photo: Media | undefined
  isHome: boolean
  /** Far out, text is too small to read, so only the shape is drawn. */
  simple: boolean
  /** The generation, when that is shown. */
  number?: number
  onFocus: (id: Id) => void
  onMenu: (id: Id, x: number, y: number) => void
}

/** What makes any shape in a chart act as a person. */
export function personProps(person: Person, isFocus: boolean, onFocus: Props['onFocus'], onMenu: Props['onMenu']) {
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': `${fullName(person)}, ${lifespan(person)}`,
    'aria-current': isFocus || undefined,
    // Visitors to a shared tree get details from one click, as phones have no right button.
    onClick: IS_VIEWER ? () => onMenu(person.id, 0, 0) : undefined,
    onDoubleClick: IS_VIEWER ? undefined : () => onFocus(person.id),
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== 'Enter') return
      if (IS_VIEWER) onMenu(person.id, 0, 0)
      else onFocus(person.id)
    },
    onContextMenu: (event: MouseEvent) => {
      event.preventDefault()
      // The keyboard menu key gives no useful position, so use the shape's own.
      const box = event.currentTarget.getBoundingClientRect()
      const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom
      onMenu(person.id, inside ? event.clientX : box.left + 20, inside ? event.clientY : box.bottom)
    }
  }
}

/** Drawn as plain SVG, not HTML, so that charts can be exported as they are. */
export const PersonCard = memo(function PersonCard({ node, person, photo, isHome, simple, number, onFocus, onMenu }: Props) {
  const place = { transform: `translate(${node.x}px, ${node.y}px)` }
  if (!person) {
    return (
      <g style={place} className="card">
        <rect x={LEFT} y={TOP} width={CARD_WIDTH} height={CARD_HEIGHT} rx={14} className="fill-page stroke-line" strokeDasharray="5 5" />
        <text textAnchor="middle" y={5} className="fill-muted" fontSize={13} fontFamily={FONT}>
          {node.unknown === 'parents' ? 'Parents not known' : 'Partner not known'}
        </text>
      </g>
    )
  }
  const given = [person.firstName, person.middleName].filter(Boolean).join(' ')
  const family = [person.lastName, person.suffix].filter(Boolean).join(' ')
  const lines = [given, family].filter(Boolean)
  if (lines.length === 0) lines.push('Unknown')
  const initials = [person.firstName, person.lastName].map((n) => n.trim()[0] ?? '').join('') || '?'
  const name = fullName(person)

  return (
    <g
      style={place}
      className={`card group cursor-pointer outline-none ${simple ? 'still' : ''}`}
      {...personProps(person, node.isFocus, onFocus, onMenu)}
    >
      <title>{`${name}\n${lifespan(person)}`}</title>
      <rect
        x={LEFT}
        y={TOP}
        width={CARD_WIDTH}
        height={CARD_HEIGHT}
        rx={14}
        strokeWidth={node.isFocus ? 3 : 1}
        className={`fill-panel group-hover:stroke-accent group-focus-visible:stroke-accent transition-[stroke] ${node.isFocus ? 'stroke-accent' : 'stroke-line'}`}
      />
      {simple ? (
        <rect x={LEFT + 8} y={TOP + 8} width={CARD_WIDTH - 16} height={CARD_HEIGHT - 16} rx={8} className={TINT[person.gender]} />
      ) : (
        <>
          <circle cx={PHOTO_X + PHOTO / 2} r={PHOTO / 2} className={TINT[person.gender]} />
          {photo ? (
            <image
              href={mediaUrl(photo)}
              x={PHOTO_X}
              y={-PHOTO / 2}
              width={PHOTO}
              height={PHOTO}
              preserveAspectRatio="xMidYMid slice"
              clipPath="url(#round-photo)"
            />
          ) : (
            <text x={PHOTO_X + PHOTO / 2} y={6} textAnchor="middle" className="fill-ink" fontSize={16} fontWeight={600} fontFamily={FONT}>
              {initials}
            </text>
          )}
          {lines.map((line, index) => (
            <text
              key={index}
              x={TEXT_X}
              y={(lines.length === 2 ? -11 : -3) + index * 17}
              className="fill-ink"
              fontSize={14}
              fontWeight={600}
              fontFamily={FONT}
            >
              {fitText(line, TEXT_WIDTH, `600 14px ${FONT}`)}
            </text>
          ))}
          <text x={TEXT_X} y={lines.length === 2 ? 23 : 16} className="fill-muted" fontSize={12} fontFamily={FONT}>
            {lifespan(person)}
          </text>
          {number === undefined ? (
            isHome && <HomeMark />
          ) : (
            <text x={-LEFT - 10} y={TOP + 17} textAnchor="end" className="fill-muted" fontSize={11} fontWeight={600} fontFamily={FONT}>
              {number}
            </text>
          )}
          {node.hiddenAbove && <MoreMark y={TOP} title="More ancestors: double-click to focus here" up />}
          {node.hiddenBelow && <MoreMark y={-TOP} title="More family: double-click to focus here" />}
        </>
      )}
    </g>
  )
})

function HomeMark() {
  return (
    <path
      aria-label="Home person"
      transform={`translate(${-LEFT - 22} ${TOP + 8})`}
      d="M7 1 1 6.2V13h4V9h4v4h4V6.2Z"
      className="fill-accent"
    />
  )
}

function MoreMark({ y, title, up }: { y: number; title: string; up?: boolean }) {
  return (
    <g transform={`translate(${-LEFT - 24} ${y})`} data-export="hide">
      <title>{title}</title>
      <circle r={8} className="fill-panel stroke-line" />
      <path d={up ? 'M-3.5 1.8 0-1.8 3.5 1.8' : 'M-3.5-1.8 0 1.8 3.5-1.8'} fill="none" strokeWidth={1.8} strokeLinecap="round" className="stroke-accent" />
    </g>
  )
}
