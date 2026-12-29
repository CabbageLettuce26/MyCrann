import { childrenOf, parentUnions, partnerIn, partnerUnions } from '../model/family'
import type { Id, Tree, Union } from '../model/types'
import { CARD_HEIGHT, CARD_WIDTH, type ChartLayout, type ChartLine, type ChartNode, type Point } from './types'

/**
 * Every chart made of cards: hourglass, pedigree, descendants and family overview.
 *
 * They are all worked out as if descendants ran down the page, then turned at
 * the end for charts that run sideways. So "x" and "left" here mean across the
 * generations, and "top" and "row" mean along them.
 *
 * There are two steps. First everything gets an x position, working from the
 * outer generations inwards. Then the rows get their heights, once it is known
 * how many lines have to pass between them.
 *
 * Someone with several partners stands between them. The nearest partner on
 * each side joins with a straight line, and further ones with an arch over the
 * cards between. Each family's children hang from the gap beside its partner.
 */

/** Space between parallel lines. */
const LANE = 14
const PADDING = 22

/** Which way the generations run, from parents to children. */
export type Direction = 'down' | 'right' | 'left'

/** Left and right edge of a block at one level. Cards and the lines below them are separate levels. */
type Span = [left: number, right: number]

interface RowHeights {
  middle(row: number): number
  top(row: number): number
  bottom(row: number): number
  arch(row: number, lane: number): number
  bus(row: number, lane: number): number
}

/** Something to draw, once its x positions have settled and the row heights are known. */
interface Item {
  xs: number[]
  draw(xs: number[], heights: RowHeights): void
}

/** Part of a chart, with its main person at x = 0. */
interface Block {
  items: Item[]
  spans: Span[]
}

export interface CardChartOptions {
  /** How many generations to show each way. */
  up: number
  down: number
  direction?: Direction
  /** Set to false for ancestors only. */
  partners?: boolean
}

/** Ancestors on one side of the focus person, descendants on the other. */
export function layoutHourglass(tree: Tree, focusId: Id, options: CardChartOptions): ChartLayout {
  const { descend, ascend, finish } = builder(tree, focusId, options)
  return finish([descend(focusId, 0), ascend(focusId, 0)])
}

/**
 * Close family: parents and everyone they had children with, full and half
 * siblings, partners and children. parentsId picks one of several sets of parents.
 */
export function layoutFamily(tree: Tree, focusId: Id, parentsId?: Id): ChartLayout {
  const { person, descend, familyRow, finish } = builder(tree, focusId, { up: 1, down: 1 })
  const child = (id: Id, row: number) => person(id, row)
  const focus = descend(focusId, 0, child)
  const unions = parentUnions(tree, focusId)
  const parents = unions.find((u) => u.id === parentsId) ?? mainParents(tree, focusId)
  if (!parents) return finish([focus])

  const [first, second] = fatherFirst(tree, parents)
  const others = (id: Id | undefined) => (id ? partnerUnions(tree, id).filter((u) => u.id !== parents.id) : [])
  const row: RowPlan = {
    people: [{ id: first ?? null, place: 0, key: parents.id }],
    families: [
      // The latest of the first parent's other families stands nearest.
      ...others(first).map((union, i, all) => ({ union, ownerId: first!, owner: 0, place: i - all.length })),
      { union: parents, ownerId: first ?? null, owner: 0, place: second ? 1 : 0 },
      ...others(second ?? first)
        .filter((u) => second && !u.partnerIds.includes(first!))
        .map((union, i) => ({ union, ownerId: second!, owner: 1, place: i + 2 }))
    ]
  }
  return finish([familyRow(row, -1, (id) => (id === focusId ? focus : person(id, 0)))])
}

/** The set of parents used where only one fits: the biological one if known. */
export function mainParents(tree: Tree, id: Id): Union | undefined {
  const unions = parentUnions(tree, id)
  const biological = (u: Union) => u.children.some((c) => c.personId === id && c.relation === 'biological')
  return unions.find((u) => u.partnerIds.length > 0 && biological(u)) ?? unions.find((u) => u.partnerIds.length > 0) ?? unions[0]
}

/** People standing in one row, and the families they have. Places count cards from the first. */
interface RowPlan {
  people: { id: Id | null; place: number; key: string }[]
  families: {
    union: Union
    ownerId: Id | null
    /** Where the owner stands, and where their partner does. The same place means no partner card. */
    owner: number
    place: number
  }[]
}

type MakeChild = (id: Id, row: number) => Block

function builder(tree: Tree, focusId: Id, options: CardChartOptions) {
  const direction = options.direction ?? 'down'
  const sideways = direction !== 'down'
  const [across, along] = sideways ? [CARD_HEIGHT, CARD_WIDTH] : [CARD_WIDTH, CARD_HEIGHT]
  const HALF = across / 2
  const PARTNER_GAP = sideways ? 34 : 40
  const SIBLING_GAP = sideways ? 14 : 24
  const FAMILY_GAP = sideways ? 30 : 44
  /** Turns the chart the right way round. */
  const turn = ([x, y]: Point): Point => (direction === 'down' ? [x, y] : [direction === 'right' ? y : -y, x])

  const nodes: ChartNode[] = []
  const lines: ChartLine[] = []
  const archLanes = new Map<number, number>()
  const busLanes = new Map<number, number>()
  const timesShown = new Map<Id, number>()
  // Relatives who marry can be reached twice. Their family is only drawn the first time.
  const drawnBelow = new Set<Id>()
  const drawnAbove = new Set<Id>()

  const card = (personId: Id | null, x: number, row: number, unionId = '', unknown: ChartNode['unknown'] = 'partner'): Item => ({
    xs: [x],
    draw([x], heights) {
      const [left, top] = turn([x!, heights.middle(row)])
      const count = personId ? (timesShown.get(personId) ?? 0) : 0
      if (personId) timesShown.set(personId, count + 1)
      nodes.push({
        key: personId ? `${personId}#${count}` : `unknown-${unionId}`,
        personId,
        unknown,
        x: left,
        y: top,
        isFocus: personId === focusId && row === 0,
        generation: row,
        hiddenAbove: false,
        hiddenBelow: false
      })
    }
  })

  const couple = (union: Union, xs: number[], points: (xs: number[], h: RowHeights) => Point[]): Item => ({
    xs,
    draw: (xs, h) =>
      lines.push({
        kind: 'couple',
        key: `couple-${union.id}-${lines.length}`,
        unionId: union.id,
        status: union.status,
        points: tidy(points(xs, h).map(turn))
      })
  })

  const child = (union: Union, childId: Id, xs: number[], points: (xs: number[], h: RowHeights) => Point[]): Item => ({
    xs,
    draw: (xs, h) =>
      lines.push({
        kind: 'child',
        key: `child-${union.id}-${childId}-${lines.length}`,
        unionId: union.id,
        childId,
        relation: union.children.find((c) => c.personId === childId)?.relation ?? 'unknown',
        points: tidy(points(xs, h).map(turn))
      })
  })

  const person = (id: Id, row: number): Block => ({ items: [card(id, 0, row)], spans: [[-HALF, HALF]] })

  function descend(id: Id, row: number, makeChild: MakeChild = descend): Block {
    const unions = options.partners === false ? [] : partnerUnions(tree, id)
    // Partners stand on both sides, in order.
    const leftCount = unions.length > 1 ? Math.floor(unions.length / 2) : 0
    const plan: RowPlan = {
      people: [{ id, place: 0, key: id }],
      families: unions.map((union, index) => {
        // Someone's only family with an unknown partner needs no empty card.
        const alone = !partnerIn(union, id) && unions.length === 1
        return {
          union,
          ownerId: id,
          owner: 0,
          place: alone ? 0 : index < leftCount ? index - leftCount : index - leftCount + 1
        }
      })
    }
    return familyRow(plan, row, makeChild)
  }

  function familyRow(plan: RowPlan, row: number, makeChild: MakeChild): Block {
    const at = (place: number) => place * (across + PARTNER_GAP)
    const families = plan.families.map(({ union, ownerId, owner, place }) => {
      const side = Math.sign(place - owner)
      const showChildren = row < options.down && !drawnBelow.has(union.id)
      if (showChildren) drawnBelow.add(union.id)
      return {
        union,
        side,
        partnerId: ownerId ? partnerIn(union, ownerId) : undefined,
        alone: side === 0,
        ownerX: at(owner),
        x: at(place),
        arch: Math.abs(place - owner) - 2,
        // Where the line to the children starts.
        junction: at(place) - side * (HALF + PARTNER_GAP / 2),
        children: showChildren ? childrenOf(tree, union).map((c) => c.id) : [],
        childXs: [] as number[],
        lane: 0
      }
    })

    // Place each family's children side by side, then centre the parents over them.
    let below: Block = { items: [], spans: [] }
    const parents = families.filter((f) => f.children.length > 0)
    for (const family of parents) {
      let block: Block = { items: [], spans: [] }
      for (const childId of family.children) {
        const next = makeChild(childId, row + 1)
        const dx = clearance(block, next, SIBLING_GAP)
        family.childXs.push(dx)
        block = join(block, shift(next, dx))
      }
      const dx = clearance(below, block, FAMILY_GAP)
      family.childXs = family.childXs.map((x) => x + dx)
      below = join(below, shift(block, dx))
    }
    const offset = average(parents.map((f) => f.junction - (f.childXs[0]! + f.childXs.at(-1)!) / 2))
    below = shift(below, offset)
    for (const family of parents) family.childXs = family.childXs.map((x) => x + offset)

    // A child almost under the junction gets a straight line instead of a tiny kink.
    for (const family of parents) {
      const near = family.childXs.find((x) => Math.abs(x - family.junction) <= PARTNER_GAP / 2 - 8)
      if (near !== undefined) family.junction = near
    }

    assignLanes(parents)
    raise(busLanes, row, Math.max(0, ...parents.map((f) => f.lane + 1)))

    const items = plan.people.map((p) => card(p.id, at(p.place), row, p.key, 'parents'))
    for (const { union, side, partnerId, alone, ownerX, x, arch, junction, children, childXs, lane } of families) {
      if (!alone) {
        items.push(card(partnerId ?? null, x, row, union.id))
        if (arch < 0) {
          items.push(
            couple(union, [ownerX + side * HALF, x - side * HALF], ([a, b], h) => [
              [a!, h.middle(row)],
              [b!, h.middle(row)]
            ])
          )
        } else {
          raise(archLanes, row, arch + 1)
          // Further arches start nearer the middle, so that they never cross.
          const inset = HALF / 4
          const arches = Math.max(...families.map((f) => f.arch)) + 1
          const start = ownerX + side * (HALF - inset - arch * Math.min(12, (HALF - inset - 10) / arches))
          items.push(
            couple(union, [start, x], ([a, b], h) => [
              [a!, h.top(row)],
              [a!, h.arch(row, arch)],
              [b!, h.arch(row, arch)],
              [b!, h.top(row)]
            ])
          )
        }
      }
      children.forEach((childId, index) => {
        items.push(
          child(union, childId, [junction, childXs[index]!], ([from, to], h) => [
            [from!, alone ? h.bottom(row) : arch < 0 ? h.middle(row) : h.arch(row, arch)],
            [from!, h.bus(row, lane)],
            [to!, h.bus(row, lane)],
            [to!, h.top(row + 1)]
          ])
        )
      })
    }
    const xs = [...plan.people.map((p) => at(p.place)), ...families.map((f) => f.x)]
    return {
      items: [...items, ...below.items],
      spans: [
        [Math.min(...xs) - HALF, Math.max(...xs) + HALF],
        ...(parents.length ? [hull(parents.flatMap((f) => [f.junction, ...f.childXs]))] : []),
        ...below.spans
      ]
    }
  }

  /** The focus person's own card is left out, because descend() draws it. */
  function ascend(id: Id, row: number): Block {
    const items = row === 0 ? [] : [card(id, 0, row)]
    const own: Span = [-HALF, HALF]
    if (-row >= options.up || drawnAbove.has(id)) return { items, spans: [own] }
    drawnAbove.add(id)

    const unions = parentUnions(tree, id).filter((u) => u.partnerIds.length > 0)
    if (unions.length === 0) return { items, spans: [own] }

    let above: Block = { items: [], spans: [] }
    let middles: number[] = []
    for (const union of unions) {
      const [first, second] = fatherFirst(tree, union)
      const left = ascend(first!, row - 1)
      let block = left
      let middle = 0
      if (second) {
        const right = ascend(second, row - 1)
        const dx = clearance(left, right, PARTNER_GAP)
        middle = dx / 2
        block = join(left, shift(right, dx))
        block.items.push(
          couple(union, [HALF, dx - HALF], ([a, b], h) => [
            [a!, h.middle(row - 1)],
            [b!, h.middle(row - 1)]
          ])
        )
      }
      const dx = clearance(above, block, FAMILY_GAP)
      middles.push(middle + dx)
      above = join(above, shift(block, dx))
    }
    const offset = -(middles[0]! + middles.at(-1)!) / 2
    above = shift(above, offset)
    middles = middles.map((x) => x + offset)

    const links = unions.map((union, index) => {
      const target = (index - (unions.length - 1) / 2) * 12
      return child(union, id, [middles[index]!, target], ([from, to], h) => [
        [from!, union.partnerIds.length > 1 ? h.middle(row - 1) : h.bottom(row - 1)],
        [from!, h.bus(row - 1, index)],
        [to!, h.bus(row - 1, index)],
        [to!, h.top(row)]
      ])
    })
    raise(busLanes, row - 1, unions.length)
    return { items: [...items, ...links, ...above.items], spans: [own, hull(middles), ...above.spans] }
  }

  /** Draws the finished blocks, with the focus person at 0, 0. */
  function finish(blocks: Block[]): ChartLayout {
    const heights = rowHeights(archLanes, busLanes, along)
    for (const { items } of blocks) for (const item of items) item.draw(item.xs, heights)
    markHidden(tree, nodes)
    const focus = nodes.find((n) => n.isFocus)!
    const [dx, dy] = [focus.x, focus.y]
    const moved = {
      nodes: nodes.map((n) => ({ ...n, x: n.x - dx, y: n.y - dy })),
      lines: lines.map((line) => ({ ...line, points: line.points.map(([x, y]): Point => [x - dx, y - dy]) }))
    }
    return { ...moved, bounds: boundsOf(moved.nodes, moved.lines) }
  }

  return { person, descend, familyRow, ascend, finish }
}

/** The two parents, with the father first where that is known. */
export function fatherFirst(tree: Tree, union: Union): Id[] {
  const [a, b] = union.partnerIds
  const swap = b && (tree.persons[a!]?.gender === 'female' || tree.persons[b]?.gender === 'male')
  return swap ? [b, a!] : union.partnerIds
}

/** How far right the next block must move to clear the one before it. */
function clearance(before: Block, next: Block, gap: number): number {
  if (before.spans.length === 0) return 0
  let dx = -Infinity
  for (let level = 0; level < Math.min(before.spans.length, next.spans.length); level++) {
    dx = Math.max(dx, before.spans[level]![1] + gap - next.spans[level]![0])
  }
  return dx
}

function shift(block: Block, dx: number): Block {
  if (dx === 0) return block
  return {
    items: block.items.map((item) => ({ ...item, xs: item.xs.map((x) => x + dx) })),
    spans: block.spans.map(([left, right]) => [left + dx, right + dx])
  }
}

function join(a: Block, b: Block): Block {
  const spans: Span[] = []
  for (let level = 0; level < Math.max(a.spans.length, b.spans.length); level++) {
    spans.push(hull([...(a.spans[level] ?? []), ...(b.spans[level] ?? [])]))
  }
  return { items: [...a.items, ...b.items], spans }
}

const hull = (xs: number[]): Span => [Math.min(...xs), Math.max(...xs)]

const average = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

function raise(map: Map<number, number>, row: number, count: number): void {
  map.set(row, Math.max(map.get(row) ?? 0, count))
}

/**
 * One person's families can have lines that pass over each other's children.
 * The family reaching across must turn off higher up. Lane 0 is the highest.
 */
function assignLanes(families: { junction: number; childXs: number[]; lane: number }[]): void {
  for (let pass = 0; pass < families.length; pass++) {
    for (let i = 0; i < families.length; i++) {
      for (let j = i + 1; j < families.length; j++) {
        const [a, b] = [families[i]!, families[j]!]
        if (b.junction <= a.childXs.at(-1)!) a.lane = Math.max(a.lane, b.lane + 1)
        else if (a.junction >= b.childXs[0]!) b.lane = Math.max(b.lane, a.lane + 1)
      }
    }
  }
}

function rowHeights(archLanes: Map<number, number>, busLanes: Map<number, number>, size: number): RowHeights {
  const rows = [...archLanes.keys(), ...busLanes.keys()]
  const first = Math.min(0, ...rows)
  const last = Math.max(0, ...rows) + 1
  const space = (lanes: number) => (lanes > 0 ? PADDING + (lanes - 1) * LANE : 0)
  const tops = new Map([[first, 0]])
  for (let row = first; row < last; row++) {
    const gap = space(busLanes.get(row) ?? 0) + space(archLanes.get(row + 1) ?? 0) + PADDING
    tops.set(row + 1, tops.get(row)! + size + gap)
  }
  const top = (row: number) => tops.get(row) ?? 0
  return {
    top,
    middle: (row) => top(row) + size / 2,
    bottom: (row) => top(row) + size,
    arch: (row, lane) => top(row) - PADDING - lane * LANE,
    bus: (row, lane) => top(row) + size + PADDING + lane * LANE
  }
}

function markHidden(tree: Tree, nodes: ChartNode[]): void {
  const shown = new Set(nodes.map((n) => n.personId))
  const hidden = (id: Id) => !shown.has(id)
  for (const node of nodes) {
    if (!node.personId) continue
    node.hiddenAbove = parentUnions(tree, node.personId).some((u) => u.partnerIds.some(hidden))
    node.hiddenBelow = partnerUnions(tree, node.personId).some(
      (u) => u.partnerIds.some(hidden) || u.children.some((c) => hidden(c.personId))
    )
  }
}

/** Drops points that do not turn a corner. */
function tidy(points: Point[]): Point[] {
  const distinct = points.filter((p, i) => i === 0 || p[0] !== points[i - 1]![0] || p[1] !== points[i - 1]![1])
  return distinct.filter((p, i) => {
    const [a, b] = [distinct[i - 1], distinct[i + 1]]
    return !a || !b || !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]))
  })
}

function boundsOf(nodes: ChartNode[], lines: ChartLine[]) {
  const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  const include = (left: number, top: number, right: number, bottom: number) => {
    bounds.left = Math.min(bounds.left, left)
    bounds.top = Math.min(bounds.top, top)
    bounds.right = Math.max(bounds.right, right)
    bounds.bottom = Math.max(bounds.bottom, bottom)
  }
  const [w, h] = [CARD_WIDTH / 2, CARD_HEIGHT / 2]
  for (const { x, y } of nodes) include(x - w, y - h, x + w, y + h)
  for (const { points } of lines) for (const [x, y] of points) include(x, y, x, y)
  return bounds
}
