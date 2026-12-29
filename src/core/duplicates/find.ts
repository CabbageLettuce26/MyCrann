import { parseDate } from '../dates/dates'
import { birthYear, deathYear, findEvent, parentUnions, partnerUnions } from '../model/family'
import type { Id, Person, Tree } from '../model/types'
import { bareSurname, canonicalFirst, similarity } from './names'

export interface Duplicate {
  /** The same for a pair whichever way round it is. */
  key: string
  a: Id
  b: Id
  score: number
  reasons: string[]
}

/** Two matching names alone score 55, so something else must agree as well. */
const THRESHOLD = 60

export const pairKey = (a: Id, b: Id): string => [a, b].sort().join('|')

export const strength = (score: number) => (score >= 85 ? 'Very likely' : score >= 70 ? 'Likely' : 'Possible')

interface Profile {
  person: Person
  firsts: string[]
  surnames: string[]
  born: number | null
  died: number | null
  exactBirth: boolean
  parents: Id[]
  partners: Id[]
  children: Id[]
}

/** Pairs that may be the same person, most likely first. Pairs in `ignored` are left out. */
export function findDuplicates(tree: Tree, ignored: ReadonlySet<string> = new Set()): Duplicate[] {
  const profiles = new Map(Object.values(tree.persons).map((p) => [p.id, profile(tree, p)]))
  const checked = new Set<string>()
  const found: Duplicate[] = []

  const compare = (group: Profile[]) => {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const [a, b] = [group[i]!, group[j]!]
        // The cheap test first, as big families make very many pairs.
        if (a.born !== null && b.born !== null && Math.abs(a.born - b.born) > 10) continue
        const key = pairKey(a.person.id, b.person.id)
        if (a === b || checked.has(key)) continue
        checked.add(key)
        if (ignored.has(key)) continue
        const { score, reasons } = scorePair(tree, a, b)
        if (score >= THRESHOLD) found.push({ key, a: a.person.id, b: b.person.id, score, reasons })
      }
    }
  }

  // People with the same first name and a similar surname.
  const byName = new Map<string, Profile[]>()
  for (const p of profiles.values()) {
    for (const surname of new Set(p.surnames.map(soundKey))) {
      for (const first of new Set(p.firsts)) {
        const key = `${first} ${surname}`
        const group = byName.get(key)
        if (group) group.push(p)
        else byName.set(key, [p])
      }
    }
  }
  byName.forEach(compare)

  // Close relatives of the same person, however their names are spelled.
  const known = (ids: Id[]) => [...new Set(ids)].map((id) => profiles.get(id)).filter((p) => p !== undefined)
  for (const p of profiles.values()) {
    compare(known(p.partners))
    compare(known(p.children))
    compare(known(p.parents))
  }
  return found.sort((x, y) => y.score - x.score)
}

function profile(tree: Tree, person: Person): Profile {
  const alternates = person.alternateNames.map((n) => n.trim().split(/\s+/))
  const birth = findEvent(person, 'birth')
  return {
    person,
    firsts: [person.firstName, ...person.nicknames, ...alternates.map((n) => n[0] ?? '')].map(canonicalFirst).filter(Boolean),
    surnames: [person.lastName, ...alternates.map((n) => (n.length > 1 ? n.at(-1)! : ''))].map(bareSurname).filter(Boolean),
    born: birthYear(person),
    died: deathYear(person),
    exactBirth: parseDate(birth?.date ?? '')?.kind === 'exact',
    parents: parentUnions(tree, person.id).flatMap((u) => u.partnerIds),
    partners: partnerUnions(tree, person.id).flatMap((u) => u.partnerIds.filter((id) => id !== person.id)),
    children: partnerUnions(tree, person.id).flatMap((u) => u.children.map((c) => c.personId))
  }
}

/** Groups surnames that sound alike: first letter, then consonants. */
function soundKey(surname: string): string {
  const codes: Record<string, string> = {
    b: '1', f: '1', p: '1', v: '1', c: '2', g: '2', j: '2', k: '2', q: '2', s: '2', x: '2', z: '2',
    d: '3', t: '3', l: '4', m: '5', n: '5', r: '6'
  }
  const first = { k: 'c', q: 'c' }[surname[0]!] ?? surname[0]!
  const rest = [...surname.slice(1)].map((l) => codes[l] ?? '').filter((c, i, all) => c !== all[i - 1])
  return first + rest.join('').slice(0, 3)
}

const NO_MATCH = { score: 0, reasons: [] }

function scorePair(tree: Tree, a: Profile, b: Profile): { score: number; reasons: string[] } {
  const [ga, gb] = [a.person.gender, b.person.gender]
  if ((ga === 'male' && gb === 'female') || (ga === 'female' && gb === 'male')) return NO_MATCH
  // Parent and child, or a couple, are never the same person.
  const linked = (x: Profile, y: Profile) => [...x.parents, ...x.partners, ...x.children].includes(y.person.id)
  if (linked(a, b)) return NO_MATCH

  let score = 0
  const reasons: string[] = []
  const add = (points: number, reason?: string) => {
    score += points
    if (reason) reasons.push(reason)
  }

  const [firstA, firstB] = [a.firsts, b.firsts]
  if (a.person.firstName && a.person.firstName.toLowerCase() === b.person.firstName.toLowerCase()) add(30, 'Same first name')
  else if (firstA.some((n) => firstB.includes(n))) add(26, 'Forms of the same first name')
  else if (best(firstA, firstB) >= 0.88) add(16, 'Similar first names')
  else return NO_MATCH

  const surname = best(a.surnames, b.surnames)
  if (surname === 1) add(25, 'Same last name')
  else if (surname >= 0.86) add(18, 'Similar last names')
  else if (a.surnames.length === 0 || b.surnames.length === 0) add(6)
  else return NO_MATCH

  const shares = (x: Id[], y: Id[]) => x.some((id) => y.includes(id))
  const names = (ids: Id[]) => ids.map((id) => tree.persons[id]).filter((p) => p !== undefined)
  const sameNames = (x: Id[], y: Id[]) =>
    names(x).some((p) =>
      names(y).some(
        (q) =>
          p.firstName !== '' &&
          canonicalFirst(p.firstName) === canonicalFirst(q.firstName) &&
          similarity(bareSurname(p.lastName), bareSurname(q.lastName)) >= 0.86
      )
    )
  const sharedParents = shares(a.parents, b.parents)

  if (a.born !== null && b.born !== null) {
    const gap = Math.abs(a.born - b.born)
    // Families often reused the name of a child who had died.
    if (sharedParents && gap >= 1 && a.exactBirth && b.exactBirth) return NO_MATCH
    if (gap === 0) add(20, 'Born the same year')
    else if (gap <= 2) add(13, `Born ${gap} ${gap === 1 ? 'year' : 'years'} apart`)
    else if (gap <= 5) add(4, `Born ${gap} years apart`)
    else if (gap <= 10) add(-12)
    else return NO_MATCH
  }
  if (a.died !== null && b.died !== null) {
    const gap = Math.abs(a.died - b.died)
    if (gap === 0) add(12, 'Died the same year')
    else if (gap > 2) add(-25)
  }

  if (sharedParents) add(20, 'Same parents')
  else if (sameNames(a.parents, b.parents)) add(15, 'Parents have matching names')
  else if (a.parents.length > 1 && b.parents.length > 1) add(-25)
  if (shares(a.partners, b.partners)) add(25, 'Same partner')
  else if (sameNames(a.partners, b.partners)) add(15, 'Partners have matching names')
  if (shares(a.children, b.children)) add(25, 'Same child')
  else if (sameNames(a.children, b.children)) add(8, 'Children have matching names')
  return { score: Math.min(score, 100), reasons }
}

function best(xs: string[], ys: string[]): number {
  return Math.max(0, ...xs.flatMap((x) => ys.map((y) => similarity(x, y))))
}
