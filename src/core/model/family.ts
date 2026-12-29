import { dateYear } from '../dates/dates'
import { isLiving } from '../dates/living'
import type { EventType, Id, LifeEvent, Person, Tree, Union } from './types'

interface FamilyIndex {
  asChild: Map<Id, Union[]>
  asPartner: Map<Id, Union[]>
}

// Saved trees never change in place, so an index stays right for as long as its unions exist.
const indexes = new WeakMap<Tree['unions'], FamilyIndex>()

function familyIndex({ unions }: Tree): FamilyIndex {
  let index = indexes.get(unions)
  if (!index) {
    index = { asChild: new Map(), asPartner: new Map() }
    for (const union of Object.values(unions)) {
      for (const { personId } of union.children) push(index.asChild, personId, union)
      for (const personId of union.partnerIds) push(index.asPartner, personId, union)
    }
    indexes.set(unions, index)
  }
  return index
}

function push(map: Map<Id, Union[]>, id: Id, union: Union) {
  const list = map.get(id)
  if (list) list.push(union)
  else map.set(id, [union])
}

/** Sets of parents. Usually one, but adopted people can have more. */
export const parentUnions = (tree: Tree, id: Id): Union[] => familyIndex(tree).asChild.get(id) ?? []

/** Every relationship the person has had, earliest first. */
export function partnerUnions(tree: Tree, id: Id): Union[] {
  const start = (u: Union) => dateYear(u.marriageDate) ?? firstChildYear(tree, u)
  return [...(familyIndex(tree).asPartner.get(id) ?? [])].sort((a, b) => start(a) - start(b))
}

export const partnerIn = (union: Union, id: Id): Id | undefined =>
  union.partnerIds.find((p) => p !== id)

/** Children eldest first, with undated ones last. */
export function childrenOf(tree: Tree, union: Union): Person[] {
  return union.children
    .map((c) => tree.persons[c.personId])
    .filter((p) => p !== undefined)
    .sort((a, b) => (birthYear(a) ?? Infinity) - (birthYear(b) ?? Infinity) || 0)
}

function firstChildYear(tree: Tree, union: Union): number {
  const first = childrenOf(tree, union)[0]
  return (first && birthYear(first)) ?? 9999
}

export const findEvent = (person: Person, type: EventType): LifeEvent | undefined =>
  person.events.find((e) => e.type === type)

export function birthYear(person: Person): number | null {
  return yearOf(person, 'birth') ?? yearOf(person, 'christening')
}

export function deathYear(person: Person): number | null {
  return yearOf(person, 'death') ?? yearOf(person, 'burial')
}

function yearOf(person: Person, type: EventType): number | null {
  const event = findEvent(person, type)
  return event ? dateYear(event.date) : null
}

/** E.g. "1880–1930", "Born 1950" or "Dates unknown". */
export function lifespan(person: Person): string {
  const born = birthYear(person)
  const died = deathYear(person)
  if (!born && !died) return person.living === 'living' ? 'Living' : 'Dates unknown'
  if (isLiving(person)) return born ? `Born ${born}` : 'Living'
  return `${born ?? '?'}–${died ?? '?'}`
}
