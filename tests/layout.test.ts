import { describe, expect, it } from 'vitest'
import { layoutFamily, layoutHourglass, type Direction } from '../src/core/layout/cards'
import { layoutFan } from '../src/core/layout/fan'
import { CARD_HEIGHT, CARD_WIDTH, type ChartLayout, type ChartLine, type Point } from '../src/core/layout/types'
import { addChild, addPartner, addPerson, addSibling, addUnion } from '../src/core/model/edits'
import { parentUnions } from '../src/core/model/family'
import { emptyTree, type Id, type Tree } from '../src/core/model/types'

const ALL = { up: 30, down: 30 }
const people = (tree: Tree, ...ids: Id[]) => ids.forEach((id) => addPerson(tree, { id, firstName: id }))
const at = (layout: ChartLayout, id: Id) => layout.nodes.find((n) => n.personId === id)!

const segments = (line: ChartLine) =>
  line.points.slice(1).map((end, i): [Point, Point] => {
    const start = line.points[i]!
    return start[0] <= end[0] && start[1] <= end[1] ? [start, end] : [end, start]
  })

/** Every way a chart could come out tangled. */
function problems({ nodes, lines }: ChartLayout): string[] {
  const found: string[] = []
  const e = 0.01
  nodes.forEach((a, i) => {
    for (const b of nodes.slice(i + 1)) {
      if (Math.abs(a.x - b.x) < CARD_WIDTH + 10 && Math.abs(a.y - b.y) < CARD_HEIGHT) found.push(`cards ${a.key} ${b.key} overlap`)
    }
  })
  const all = lines.flatMap((line) => segments(line).map((s) => ({ line, s })))
  for (const { line, s: [[x1, y1], [x2, y2]] } of all) {
    if (x1 !== x2 && y1 !== y2) found.push(`${line.key} is slanted`)
    for (const n of nodes) {
      const [w, h] = [CARD_WIDTH / 2 - e, CARD_HEIGHT / 2 - e]
      if (x2 > n.x - w && x1 < n.x + w && y2 > n.y - h && y1 < n.y + h) found.push(`${line.key} runs through ${n.key}`)
    }
  }
  all.forEach(({ line, s: a }, i) => {
    for (const { line: other, s: b } of all.slice(i + 1)) {
      if (other.unionId === line.unionId) continue
      const apart =
        a[1][0] < b[0][0] - e || b[1][0] < a[0][0] - e || a[1][1] < b[0][1] - e || b[1][1] < a[0][1] - e
      if (!apart) found.push(`${line.key} touches ${other.key}`)
    }
  })
  return found
}

describe('hourglass', () => {
  it('puts children under the right pair of parents, with the person between partners', () => {
    const tree = emptyTree()
    people(tree, 'p', 'first', 'second', 'third', 'a1', 'a2', 'a3', 'b1', 'c1', 'c2')
    const unions = [
      addUnion(tree, ['p', 'first'], { status: 'divorced', marriageDate: '1880' }),
      addUnion(tree, ['p', 'second'], { status: 'separated', marriageDate: '1890' }),
      addUnion(tree, ['p', 'third'], { status: 'married', marriageDate: '1900' })
    ]
    for (const c of ['a1', 'a2', 'a3']) addChild(tree, unions[0]!, c)
    addChild(tree, unions[1]!, 'b1', 'adopted')
    for (const c of ['c1', 'c2']) addChild(tree, unions[2]!, c)
    const layout = layoutHourglass(tree, 'p', ALL)
    expect(problems(layout)).toEqual([])
    expect(['first', 'p', 'second', 'third'].map((id) => at(layout, id).x)).toEqual([-240, 0, 240, 480])
    const xs = ['a1', 'a2', 'a3', 'b1', 'c1', 'c2'].map((id) => at(layout, id).x)
    expect(xs).toEqual([...xs].sort((a, b) => a - b))
    for (const line of layout.lines) {
      if (line.kind !== 'child') continue
      const child = at(layout, line.childId)
      expect(line.points.at(-1)).toEqual([child.x, child.y - CARD_HEIGHT / 2])
      expect(tree.unions[line.unionId]!.children.some((c) => c.personId === line.childId)).toBe(true)
    }
    expect(layout.lines.find((l) => l.kind === 'child' && l.childId === 'b1')).toMatchObject({ relation: 'adopted' })
  })

  it('shows ancestors above, fathers on the left, and every set of parents', () => {
    const tree = emptyTree()
    people(tree, 'p', 'gran', 'adopter', 'adopter2')
    addPerson(tree, { id: 'mum', gender: 'female' })
    addPerson(tree, { id: 'dad', gender: 'male' })
    addChild(tree, addUnion(tree, ['mum', 'dad'], { status: 'divorced' }), 'p')
    addChild(tree, addUnion(tree, ['adopter', 'adopter2']), 'p', 'adopted')
    addChild(tree, addUnion(tree, ['gran']), 'mum')
    const layout = layoutHourglass(tree, 'p', ALL)
    expect(problems(layout)).toEqual([])
    expect(at(layout, 'p')).toMatchObject({ x: 0, y: 0, isFocus: true })
    expect(at(layout, 'dad').x).toBeLessThan(at(layout, 'mum').x)
    expect(at(layout, 'gran').y).toBeLessThan(at(layout, 'mum').y)
    expect(at(layout, 'adopter').generation).toBe(-1)
  })

  it('marks what the generation limit leaves out', () => {
    const tree = emptyTree()
    people(tree, 'gran', 'mum', 'p', 'kid', 'grandkid')
    const chain = ['gran', 'mum', 'p', 'kid', 'grandkid']
    chain.slice(1).forEach((id, i) => addChild(tree, addUnion(tree, [chain[i]!]), id))
    const layout = layoutHourglass(tree, 'p', { up: 1, down: 1 })
    expect(layout.nodes.map((n) => n.personId).sort()).toEqual(['kid', 'mum', 'p'])
    expect(at(layout, 'mum')).toMatchObject({ hiddenAbove: true, hiddenBelow: false })
    expect(at(layout, 'kid')).toMatchObject({ hiddenAbove: false, hiddenBelow: true })
  })

  it('draws a family once when cousins marry', () => {
    const tree = emptyTree()
    people(tree, 'top', 'a', 'b', 'x', 'y', 'kid')
    const u = addUnion(tree, ['top'])
    addChild(tree, u, 'a')
    addChild(tree, u, 'b')
    addChild(tree, addUnion(tree, ['a']), 'x')
    addChild(tree, addUnion(tree, ['b']), 'y')
    addChild(tree, addUnion(tree, ['x', 'y']), 'kid')
    const down = layoutHourglass(tree, 'top', ALL)
    expect(down.nodes.filter((n) => n.personId === 'kid')).toHaveLength(1)
    expect(new Set(down.nodes.map((n) => n.key)).size).toBe(down.nodes.length)
    expect(problems(down)).toEqual([])
    expect(problems(layoutHourglass(tree, 'kid', ALL))).toEqual([])
  })

  it('never tangles, over 150 random trees', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const { tree, ids } = randomTree(seed, 60)
      for (const id of [ids[0]!, ids[20]!, ids[40]!]) {
        for (const direction of ['down', 'right', 'left'] as Direction[]) {
          const layout = layoutHourglass(tree, id, { ...ALL, direction })
          expect(problems(layout), `seed ${seed}, person ${id}, ${direction}`).toEqual([])
        }
        for (const parents of [undefined, ...parentUnions(tree, id).map((u) => u.id)]) {
          expect(problems(layoutFamily(tree, id, parents)), `family, seed ${seed}, person ${id}`).toEqual([])
        }
      }
    }
  })

  it('lays out 5,000 people quickly', () => {
    const { tree, ids } = randomTree(7, 5000, 0)
    const start = performance.now()
    const layout = layoutHourglass(tree, ids[0]!, ALL)
    expect(performance.now() - start).toBeLessThan(1000)
    expect(layout.nodes.length).toBeGreaterThan(1000)
  })
})

describe('pedigree and descendants', () => {
  const line = () => {
    const tree = emptyTree()
    people(tree, 'gran', 'p', 'kid')
    addPerson(tree, { id: 'dad', gender: 'male' })
    addPerson(tree, { id: 'mum', gender: 'female' })
    addPerson(tree, { id: 'wife', gender: 'female' })
    addChild(tree, addUnion(tree, ['mum', 'dad']), 'p')
    addChild(tree, addUnion(tree, ['gran']), 'mum')
    addChild(tree, addUnion(tree, ['p', 'wife']), 'kid')
    return tree
  }

  it('runs a pedigree to the right, father on top, without partners', () => {
    const layout = layoutHourglass(line(), 'p', { up: 9, down: 0, direction: 'left', partners: false })
    expect(layout.nodes.map((n) => n.personId).sort()).toEqual(['dad', 'gran', 'mum', 'p'])
    expect(at(layout, 'p')).toMatchObject({ x: 0, y: 0, hiddenBelow: true })
    expect(at(layout, 'dad').x).toBeGreaterThan(CARD_WIDTH)
    expect(at(layout, 'dad').x).toBe(at(layout, 'mum').x)
    expect(at(layout, 'dad').y).toBeLessThan(at(layout, 'mum').y)
    expect(at(layout, 'gran').x).toBeGreaterThan(at(layout, 'mum').x)
  })

  it('runs descendants to the right', () => {
    const layout = layoutHourglass(line(), 'gran', { up: 0, down: 9, direction: 'right' })
    expect(layout.nodes).toHaveLength(6)
    const xs = ['gran', 'mum', 'p', 'kid'].map((id) => at(layout, id).x)
    expect(xs).toEqual([...xs].sort((a, b) => a - b))
  })
})

describe('family overview', () => {
  it('shows half-siblings under the right parents', () => {
    const tree = emptyTree()
    people(tree, 'p', 'full', 'dadhalf', 'mumhalf', 'ex', 'new', 'wife', 'kid', 'grandkid', 'gran')
    addPerson(tree, { id: 'dad', gender: 'male' })
    addPerson(tree, { id: 'mum', gender: 'female' })
    const main = addUnion(tree, ['dad', 'mum'], { status: 'divorced' })
    addChild(tree, main, 'p')
    addChild(tree, main, 'full')
    addChild(tree, addUnion(tree, ['dad', 'ex']), 'dadhalf')
    addChild(tree, addUnion(tree, ['mum', 'new']), 'mumhalf')
    addChild(tree, addUnion(tree, ['p', 'wife']), 'kid')
    addChild(tree, addUnion(tree, ['kid']), 'grandkid')
    addChild(tree, addUnion(tree, ['gran']), 'dad')
    const layout = layoutFamily(tree, 'p')
    expect(problems(layout)).toEqual([])
    expect(layout.nodes.map((n) => n.personId).sort()).toEqual(
      ['dad', 'dadhalf', 'ex', 'full', 'kid', 'mum', 'mumhalf', 'new', 'p', 'wife']
    )
    // Every line is straight or has a proper corner, never a tiny kink.
    for (const l of layout.lines) for (const [a, b] of segments(l)) expect(b[0] - a[0] + b[1] - a[1]).toBeGreaterThan(12)
    const order = ['ex', 'dad', 'mum', 'new'].map((id) => at(layout, id).x)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(at(layout, 'p')).toMatchObject({ x: 0, y: 0 })
    expect(at(layout, 'kid').hiddenBelow).toBe(true)
    expect(at(layout, 'dad').hiddenAbove).toBe(true)
  })

  it('works with no parents, unknown parents and one parent', () => {
    const tree = emptyTree()
    people(tree, 'p', 'sister', 'mum', 'half')
    // A fresh copy each time, as saved trees are never changed in place.
    const layout = () => layoutFamily({ ...tree, unions: { ...tree.unions } }, 'p')
    expect(layout().nodes).toHaveLength(1)
    addSibling(tree, 'p', 'sister')
    const unknown = layout()
    expect(problems(unknown)).toEqual([])
    expect(unknown.nodes.map((n) => n.personId)).toEqual(expect.arrayContaining([null, 'p', 'sister']))
    const siblings = Object.keys(tree.unions)[0]!
    addPartner(tree, siblings, 'mum')
    addChild(tree, addUnion(tree, ['mum']), 'half')
    const one = layout()
    expect(problems(one)).toEqual([])
    expect(one.nodes.map((n) => n.personId)).toEqual(expect.arrayContaining(['mum', 'half', 'sister']))
  })
})

describe('fan', () => {
  it('gives each person their share of the wheel, father first', () => {
    const tree = emptyTree()
    people(tree, 'p', 'adopter')
    addPerson(tree, { id: 'mum', gender: 'female' })
    addPerson(tree, { id: 'dad', gender: 'male' })
    addPerson(tree, { id: 'gran', gender: 'female' })
    addChild(tree, addUnion(tree, ['adopter']), 'p', 'adopted')
    addChild(tree, addUnion(tree, ['mum', 'dad'], { status: 'divorced' }), 'p')
    addChild(tree, addUnion(tree, ['gran']), 'mum')
    const { sectors, couples } = layoutFan(tree, 'p', { generations: 5, sweep: 180 })
    const find = (id: Id) => sectors.find((s) => s.personId === id)!
    expect(find('dad')).toMatchObject({ generation: 1, start: -90, end: 0 })
    expect(find('mum')).toMatchObject({ generation: 1, start: 0, end: 90 })
    // A lone grandmother keeps the mother's side of the pair.
    expect(find('gran')).toMatchObject({ generation: 2, start: 45, end: 90 })
    expect(find('adopter')).toBeUndefined()
    expect(couples.find((c) => c.angle === 0)).toMatchObject({ status: 'divorced' })
    // Gaps are shown for the missing parents of known people only.
    expect(sectors.filter((s) => !s.personId)).toHaveLength(1 + 2 + 2)
  })
})

/** People marry up to five times, sometimes to unknown partners, and may have two sets of parents. */
function randomTree(seed: number, size: number, extraParents = 0.1): { tree: Tree; ids: Id[] } {
  let state = seed * 7919
  const random = () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
  const tree = emptyTree()
  const ids: Id[] = []
  const add = () => {
    const id = `p${ids.length}`
    addPerson(tree, { id, gender: random() < 0.5 ? 'male' : 'female' })
    ids.push(id)
    return id
  }
  const queue = [add()]
  while (ids.length < size) {
    const id = queue.shift() ?? add()
    const count = random() < 0.6 ? 1 : Math.floor(random() * 6)
    for (let i = 0; i < count; i++) {
      const union = addUnion(tree, random() < 0.8 ? [id, add()] : [id])
      const children = Math.floor(random() * 5)
      for (let c = 0; c < children; c++) {
        const child = add()
        // Added directly: a new person cannot be their own ancestor, and the check is slow in bulk.
        tree.unions[union]!.children.push({ personId: child, relation: 'biological' })
        queue.push(child)
        if (random() < extraParents) addChild(tree, addUnion(tree, random() < 0.5 ? [add(), add()] : [add()]), child, 'adopted')
      }
    }
  }
  return { tree, ids }
}
