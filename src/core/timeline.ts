import { dateOrder, dateYear } from './dates/dates'
import { bloodLabel } from './kinship/labels'
import { findRelationships } from './kinship/relationship'
import { fullName } from './model/edits'
import { birthYear, childrenOf, deathYear, parentUnions, partnerIn, partnerUnions } from './model/family'
import { eventTitle } from './model/labels'
import type { EventType, Id, Person, Tree, Union } from './model/types'

export interface TimelineEntry {
  key: string
  personIds: Id[]
  type: EventType | 'marriage' | 'ending'
  title: string
  date: string
  place: string
  /** For sorting. Null when there is no usable date. */
  order: number | null
  year: number | null
  /** Age of the person the timeline is about. */
  age: number | null
}

/** Everything recorded in the tree, oldest first and undated last. */
export function treeTimeline(tree: Tree): TimelineEntry[] {
  return sorted([
    ...Object.values(tree.persons).flatMap((p) => ownEvents(p, `${fullName(p)}: `)),
    ...Object.values(tree.unions).flatMap((u) => unionEvents(tree, u))
  ])
}

/** One person's life, with the births, marriages and deaths around them. */
export function personTimeline(tree: Tree, id: Id): TimelineEntry[] {
  const person = tree.persons[id]
  if (!person) return []
  const [born, died] = [birthYear(person), deathYear(person)]
  const duringLife = (e: TimelineEntry) =>
    e.year !== null && (born === null || e.year >= born) && (died === null || e.year <= died)

  const parents = parentUnions(tree, id).flatMap((u) => u.partnerIds)
  const siblings = parentUnions(tree, id).flatMap((u) => u.children.map((c) => c.personId))
  const partners = partnerUnions(tree, id).flatMap((u) => partnerIn(u, id) ?? [])
  const children = partnerUnions(tree, id).flatMap((u) => childrenOf(tree, u).map((c) => c.id))
  const about = (ids: Id[], types: EventType[]) =>
    [...new Set(ids)].flatMap((relativeId) => {
      const relative = tree.persons[relativeId]
      if (!relative || relativeId === id) return []
      const relation = findRelationships(tree, id, relativeId)[0]?.label ?? bloodLabel({ up: 1, down: 1 }, relative.gender)
      return ownEvents(relative, '')
        .filter((e) => types.includes(e.type as EventType))
        .map((e) => ({ ...e, title: `${e.title} of ${relation} ${fullName(relative)}` }))
    })

  const family = [...about([...siblings, ...children], ['birth', 'death']), ...about([...parents, ...partners], ['death'])]
  return sorted([
    ...ownEvents(person, ''),
    ...partnerUnions(tree, id).flatMap((u) => unionEvents(tree, u, id)),
    ...family.filter(duringLife)
  ]).map((e) => ({ ...e, age: born !== null && e.year !== null && e.year >= born ? e.year - born : null }))
}

function ownEvents(person: Person, prefix: string): TimelineEntry[] {
  return person.events.map((event) => {
    const detail = event.type !== 'custom' && event.label ? `, ${event.label}` : ''
    return entry(`${person.id} ${event.id}`, [person.id], event.type, prefix + eventTitle(event) + detail, event.date, event.place)
  })
}

function unionEvents(tree: Tree, union: Union, viewerId?: Id): TimelineEntry[] {
  const names = union.partnerIds
    .filter((id) => id !== viewerId)
    .map((id) => tree.persons[id])
    .filter((p) => p !== undefined)
    .map(fullName)
  const who = names.join(' and ') || 'someone not known'
  const found: TimelineEntry[] = []
  if (union.marriageDate || union.marriagePlace) {
    const title = viewerId ? `Marriage to ${who}` : `Marriage of ${who}`
    found.push(entry(`${union.id} marriage`, union.partnerIds, 'marriage', title, union.marriageDate, union.marriagePlace))
  }
  if (union.endDate && (union.status === 'divorced' || union.status === 'separated')) {
    const what = union.status === 'divorced' ? 'Divorce' : 'Separation'
    found.push(entry(`${union.id} ending`, union.partnerIds, 'ending', `${what} ${viewerId ? 'from' : 'of'} ${who}`, union.endDate, ''))
  }
  return found
}

function entry(key: string, personIds: Id[], type: TimelineEntry['type'], title: string, date: string, place: string): TimelineEntry {
  return { key, personIds, type, title, date, place, order: dateOrder(date), year: dateYear(date), age: null }
}

function sorted(entries: TimelineEntry[]): TimelineEntry[] {
  return entries.sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || 0)
}
