import { parentUnions, partnerIn, partnerUnions } from '../model/family'
import type { ChildRelation, Gender, Id, Tree, Union } from '../model/types'
import { bloodLabel, spouseWord, type Steps } from './labels'

/** One person on the way from the first person to the second. */
export interface PathStep {
  personId: Id
  /** How they are reached from the person before. */
  step: 'start' | 'parent' | 'child' | 'partner'
  unionId?: Id
  /** The other shared ancestor, when both parents are shared. */
  alsoId?: Id
}

export interface Relationship {
  /** What the second person is to the first. */
  label: string
  notes: string[]
  path: PathStep[]
}

interface Blood extends Steps {
  path: PathStep[]
  notes: string[]
}

interface Climb {
  distance: number
  childId?: Id
  union?: Union
  relation?: ChildRelation
}

/** Every way two people are related, closest first. Empty if there is no link at all. */
export function findRelationships(tree: Tree, a: Id, b: Id): Relationship[] {
  if (a === b) return [{ label: 'same person', notes: [], path: [{ personId: a, step: 'start' }] }]
  const gender = genderOf(tree, b)
  const found: Relationship[] = [
    ...asPartners(tree, a, b),
    ...bloodRelations(tree, a, b).map((blood) => ({ ...blood, label: bloodLabel(blood, gender) }))
  ]
  if (found.length === 0) found.push(...stepAndFoster(tree, a, b))
  if (found.length === 0) found.push(...inLaws(tree, a, b))
  if (found.length === 0) found.push(...anyLink(tree, a, b))
  return found.filter((r, i) => found.findIndex((other) => other.label === r.label) === i).slice(0, 3)
}

const genderOf = (tree: Tree, id: Id): Gender => tree.persons[id]?.gender ?? 'unknown'

function partnersOf(tree: Tree, id: Id): { id: Id; union: Union }[] {
  return partnerUnions(tree, id).flatMap((union) => {
    const partnerId = partnerIn(union, id)
    return partnerId ? [{ id: partnerId, union }] : []
  })
}

function asPartners(tree: Tree, a: Id, b: Id): Relationship[] {
  return partnersOf(tree, a)
    .filter((p) => p.id === b)
    .map(({ union }) => ({
      label: partnerLabel(union, genderOf(tree, b)),
      notes: union.status === 'separated' ? ['They are separated.'] : [],
      path: [
        { personId: a, step: 'start' },
        { personId: b, step: 'partner', unionId: union.id }
      ]
    }))
}

function partnerLabel(union: Union, gender: Gender): string {
  if (union.status === 'married' || union.status === 'separated') return spouseWord(gender)
  if (union.status === 'divorced') return `ex-${spouseWord(gender)}`
  return 'partner'
}

const endedNote = (union: Union) =>
  union.status === 'divorced' ? ['This is through a marriage that ended in divorce.'] : []

/** Step and foster links do not make people blood relations. Adoption counts, but is pointed out. */
function ancestorsOf(tree: Tree, id: Id): Map<Id, Climb> {
  const found = new Map<Id, Climb>([[id, { distance: 0 }]])
  // A map grows while it is being read, which makes this a breadth-first search.
  for (const [childId, { distance }] of found) {
    for (const union of parentUnions(tree, childId)) {
      const relation = relationIn(union, childId)
      if (relation === 'step' || relation === 'foster') continue
      for (const parentId of union.partnerIds) {
        if (!found.has(parentId)) found.set(parentId, { distance: distance + 1, childId, union, relation })
      }
    }
  }
  return found
}

const relationIn = (union: Union, childId: Id) => union.children.find((c) => c.personId === childId)?.relation

function bloodRelations(tree: Tree, a: Id, b: Id): Blood[] {
  const fromA = ancestorsOf(tree, a)
  const fromB = ancestorsOf(tree, b)
  const found = new Map<string, Blood>()

  for (const [ancestorId, endA] of fromA) {
    const endB = fromB.get(ancestorId)
    if (!endB) continue
    const lineA = climb(fromA, ancestorId)
    const lineB = climb(fromB, ancestorId)
    // If the two lines have already met lower down, this ancestor adds nothing new.
    const lower = new Set(lineA.slice(1).map((c) => c.id))
    if (lineB.slice(1).some((c) => lower.has(c.id))) continue
    // A shared mother and father give the same answer, so they are kept as one.
    const key = `${endA.childId} ${endB.childId}`
    if (found.has(key)) continue

    const { union: unionA } = endA
    const { union: unionB } = endB
    let alsoId: Id | undefined
    let half = false
    const notes: string[] = []
    if (unionA && unionB) {
      const other = partnerIn(unionA, ancestorId)
      if (other && unionB.partnerIds.includes(other)) alsoId = other
      else if (unionA !== unionB) {
        half = true
        if (unionA.partnerIds.length < 2 || unionB.partnerIds.length < 2) {
          notes.push('One of the other parents is not known, so the link may be full rather than half.')
        }
      }
    }
    const adopted = [...lineA, ...lineB].some((c) => c.relation === 'adopted')
    const direct = endA.distance + endB.distance === 1 || (endA.distance === 1 && endB.distance === 1)
    if (adopted && !direct) notes.push('This is through an adoption.')

    found.set(key, {
      up: endA.distance,
      down: endB.distance,
      half,
      adopted,
      notes,
      path: [
        // Up from the first person to the shared ancestor, then down to the second.
        ...lineA.toReversed().map((c, i): PathStep => {
          if (i === 0) return { personId: c.id, step: 'start' }
          return { personId: c.id, step: 'parent', unionId: c.unionId, ...(c.id === ancestorId && { alsoId }) }
        }),
        ...lineB.slice(1).map((c, i): PathStep => ({ personId: c.id, step: 'child', unionId: lineB[i]!.unionId }))
      ]
    })
  }
  return [...found.values()].sort((x, y) => x.up + x.down - y.up - y.down || Number(x.half) - Number(y.half))
}

/** The line from an ancestor down to the person the search began with, ancestor first. */
function climb(from: Map<Id, Climb>, ancestorId: Id) {
  const line: { id: Id; relation?: ChildRelation; unionId?: Id }[] = []
  for (let id: Id | undefined = ancestorId; id !== undefined; id = from.get(id)!.childId) {
    line.push({ id })
  }
  // Each person below the ancestor is a child of the union that led up from them.
  for (let i = 1; i < line.length; i++) {
    const up = from.get(line[i - 1]!.id)!
    line[i]!.relation = up.relation
    line[i - 1]!.unionId = up.union?.id
  }
  return line
}

function stepAndFoster(tree: Tree, a: Id, b: Id): Relationship[] {
  const genderB = genderOf(tree, b)
  const parent = bloodLabel({ up: 1, down: 0 }, genderB)
  const child = bloodLabel({ up: 0, down: 1 }, genderB)
  const found: Relationship[] = []

  // Recorded as a step or foster child.
  for (const [childId, parentId, label, step] of [[a, b, parent, 'parent'], [b, a, child, 'child']] as const) {
    for (const union of parentUnions(tree, childId)) {
      const relation = relationIn(union, childId)
      if (!union.partnerIds.includes(parentId) || (relation !== 'step' && relation !== 'foster')) continue
      found.push({
        label: relation === 'step' ? `step-${label}` : `foster ${label}`,
        notes: [],
        path: [{ personId: a, step: 'start' }, { personId: b, step, unionId: union.id }]
      })
    }
  }

  // The partner of a parent or grandparent, and the reverse.
  for (const { id, union } of partnersOf(tree, b)) {
    const blood = bloodRelations(tree, a, id).find((r) => r.down === 0)
    if (blood) {
      found.push({
        label: `step-${bloodLabel({ up: blood.up, down: 0 }, genderB)}`,
        notes: [...blood.notes, ...endedNote(union)],
        path: [...blood.path, { personId: b, step: 'partner', unionId: union.id }]
      })
    }
  }
  for (const { id, union } of partnersOf(tree, a)) {
    const blood = bloodRelations(tree, id, b).find((r) => r.up === 0)
    if (blood) {
      found.push({
        label: `step-${bloodLabel({ up: 0, down: blood.down }, genderB)}`,
        notes: [...blood.notes, ...endedNote(union)],
        path: viaPartner(a, union, blood.path)
      })
    }
  }

  // Children of two people who became partners.
  for (const up of parentUnions(tree, a)) {
    for (const parentId of up.partnerIds) {
      for (const { id, union } of partnersOf(tree, parentId)) {
        const down = partnerUnions(tree, id).find((u) => relationIn(u, b))
        if (!down) continue
        found.push({
          label: `step-${bloodLabel({ up: 1, down: 1 }, genderB)}`,
          notes: endedNote(union),
          path: [
            { personId: a, step: 'start' },
            { personId: parentId, step: 'parent', unionId: up.id },
            { personId: id, step: 'partner', unionId: union.id },
            { personId: b, step: 'child', unionId: down.id }
          ]
        })
      }
    }
  }
  return found.sort((x, y) => x.path.length - y.path.length)
}

function inLaws(tree: Tree, a: Id, b: Id): Relationship[] {
  const gender = genderOf(tree, b)
  const found: Relationship[] = []
  const isSibling = (r: Steps) => r.up === 1 && r.down === 1

  // Someone who married into the family.
  for (const { id, union } of partnersOf(tree, b)) {
    const blood = bloodRelations(tree, a, id)[0]
    if (!blood) continue
    const label = bloodLabel(blood, gender)
    found.push({
      label:
        blood.up === 0 || isSibling(blood)
          ? `${label}-in-law`
          : blood.down === 1
            ? `${label} by marriage`
            : `${partnerLabel(union, gender)} of ${bloodLabel(blood, genderOf(tree, id))}`,
      notes: [...blood.notes, ...endedNote(union)],
      path: [...blood.path, { personId: b, step: 'partner', unionId: union.id }]
    })
  }
  // The family someone married into.
  for (const { id, union } of partnersOf(tree, a)) {
    const blood = bloodRelations(tree, id, b)[0]
    if (!blood) continue
    const label = bloodLabel(blood, gender)
    found.push({
      label: blood.down === 0 || isSibling(blood) ? `${label}-in-law` : `${partnerLabel(union, genderOf(tree, id))}’s ${label}`,
      notes: [...blood.notes, ...endedNote(union)],
      path: viaPartner(a, union, blood.path)
    })
  }
  return found.sort((x, y) => x.path.length - y.path.length)
}

function viaPartner(a: Id, union: Union, path: PathStep[]): PathStep[] {
  const [first, ...rest] = path
  return [{ personId: a, step: 'start' }, { ...first!, step: 'partner', unionId: union.id }, ...rest]
}

/** The shortest chain through any parents, children and partners. */
function anyLink(tree: Tree, a: Id, b: Id): Relationship[] {
  const from = new Map<Id, PathStep & { previous?: Id }>([[a, { personId: a, step: 'start' }]])
  for (const [id] of from) {
    if (id === b) break
    const visit = (personId: Id, step: PathStep['step'], unionId: Id) => {
      if (!from.has(personId)) from.set(personId, { personId, step, unionId, previous: id })
    }
    for (const u of parentUnions(tree, id)) for (const p of u.partnerIds) visit(p, 'parent', u.id)
    for (const u of partnerUnions(tree, id)) {
      for (const p of u.partnerIds) visit(p, 'partner', u.id)
      for (const c of u.children) visit(c.personId, 'child', u.id)
    }
  }
  if (!from.has(b)) return []
  const path: PathStep[] = []
  for (let id: Id | undefined = b; id !== undefined; id = from.get(id)!.previous) {
    const { previous: _, ...step } = from.get(id)!
    path.unshift(step)
  }
  return [{ label: 'connected through marriage', notes: ['There is no simple name for this link.'], path }]
}
