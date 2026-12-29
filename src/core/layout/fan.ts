import type { Id, Tree, UnionStatus } from '../model/types'
import { fatherFirst, mainParents } from './cards'
import type { Bounds } from './types'

/** One person's slice of the wheel. Angles are in degrees, clockwise from straight up. */
export interface FanSector {
  key: string
  /** Null for a missing parent of someone who is known. */
  personId: Id | null
  generation: number
  start: number
  end: number
  inner: number
  outer: number
  /** Which grandparent's side this is, 0 to 3, for colouring. */
  branch: number
  /** Narrow slices have their text running outwards instead of around. */
  radialText: boolean
}

export interface FanLayout {
  sectors: FanSector[]
  /** The edge between two parents, which shows whether they were married, divorced and so on. */
  couples: { key: string; status: UnionStatus; angle: number; inner: number; outer: number }[]
  centre: number
  bounds: Bounds
}

const CENTRE = 88
const WIDE_RING = 84
const NARROW_RING = 158
/** Slices less wide than this cannot fit a name around the ring. */
const NARROW_BELOW = 120

export function layoutFan(tree: Tree, focusId: Id, options: { generations: number; sweep: number }): FanLayout {
  const { generations, sweep } = options
  const sectors: FanSector[] = []
  const couples: FanLayout['couples'] = []

  const rings: { inner: number; outer: number; radialText: boolean }[] = [{ inner: 0, outer: CENTRE, radialText: false }]
  for (let g = 1; g <= generations; g++) {
    const inner = rings[g - 1]!.outer
    const arc = ((sweep / 2 ** g) * Math.PI * (inner + WIDE_RING / 2)) / 180
    const radialText = arc < NARROW_BELOW
    rings.push({ inner, outer: inner + (radialText ? NARROW_RING : WIDE_RING), radialText })
  }

  let shown = 0
  const visit = (id: Id, generation: number, slot: number) => {
    shown = Math.max(shown, generation)
    if (generation === generations) return
    const union = mainParents(tree, id)
    const [father, mother] = union ? pair(tree, fatherFirst(tree, union)) : []
    const next = generation + 1
    const width = sweep / 2 ** next
    const ring = rings[next]!
    for (const [side, personId] of [father, mother].entries()) {
      const place = slot * 2 + side
      sectors.push({
        ...ring,
        key: `${next}-${place}`,
        personId: personId ?? null,
        generation: next,
        start: -sweep / 2 + place * width,
        end: -sweep / 2 + (place + 1) * width,
        branch: next === 1 ? place * 2 : Math.floor(place / 2 ** (next - 2))
      })
      if (personId) visit(personId, next, place)
    }
    if (union && father && mother) {
      couples.push({ key: union.id + next + slot, status: union.status, angle: -sweep / 2 + (slot * 2 + 1) * width, ...ring })
    }
    shown = Math.max(shown, next)
  }
  visit(focusId, 0, 0)

  const radius = rings[shown]!.outer
  const low = sweep >= 360 ? radius : Math.max(CENTRE, -radius * Math.cos((sweep * Math.PI) / 360))
  return { sectors, couples, centre: CENTRE, bounds: { left: -radius, right: radius, top: -radius, bottom: low } }
}

/** A lone mother goes on the mother's side. */
function pair(tree: Tree, ids: Id[]): [Id | undefined, Id | undefined] {
  const [first, second] = ids
  if (first && !second && tree.persons[first]?.gender === 'female') return [undefined, first]
  return [first, second]
}
