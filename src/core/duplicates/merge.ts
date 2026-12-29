import { fullName } from '../model/edits'
import type { Citation, EventType, Id, LifeEvent, Person, Tree, Union } from '../model/types'
import { VITAL_TYPES } from '../model/labels'

/** Details where only one answer can be kept. */
export const CHOICE_FIELDS = [
  'firstName', 'middleName', 'lastName', 'suffix', 'gender', 'living', 'profileMediaId', ...VITAL_TYPES
] as const
export type ChoiceField = (typeof CHOICE_FIELDS)[number]

/** Which of the two people each detail comes from. */
export type Choices = Record<ChoiceField, 'keep' | 'remove'>

const isVitalField = (field: ChoiceField): field is (typeof VITAL_TYPES)[number] =>
  (VITAL_TYPES as readonly string[]).includes(field)

const firstEvent = (person: Person, type: EventType) => person.events.find((e) => e.type === type)

/** Empty when this person has nothing to offer for the field. */
export function choiceValue(person: Person, field: ChoiceField): string {
  if (isVitalField(field)) {
    const event = firstEvent(person, field)
    return event ? [event.date, event.place].filter(Boolean).join(', ') || 'Yes, date unknown' : ''
  }
  if (field === 'gender') return person.gender === 'unknown' ? '' : person.gender
  if (field === 'living') return person.living === 'auto' ? '' : person.living
  return person[field] ?? ''
}

/** Prefers the person being kept, and fills their gaps from the other. */
export function defaultChoices(keep: Person, remove: Person): Choices {
  const from = (field: ChoiceField) => (!choiceValue(keep, field) && choiceValue(remove, field) ? 'remove' : 'keep')
  return Object.fromEntries(CHOICE_FIELDS.map((field) => [field, from(field)])) as Choices
}

/**
 * Joins two records of the same person. Chosen details win, and everything
 * else is combined, so nothing recorded on either side is lost.
 */
export function mergePersons(tree: Tree, keepId: Id, removeId: Id, choices: Choices): void {
  const keep = tree.persons[keepId]
  const remove = tree.persons[removeId]
  if (!keep || !remove || keepId === removeId) throw new Error('Choose two different people to merge.')

  const names = [fullName(keep), fullName(remove)]
  const pick = <F extends 'firstName' | 'middleName' | 'lastName' | 'suffix' | 'gender' | 'living' | 'profileMediaId'>(field: F): Person[F] =>
    (choices[field] === 'keep' ? keep : remove)[field]
  const { events, sameAs } = mergeEvents(keep, remove, choices)

  const merged: Person = {
    id: keepId,
    firstName: pick('firstName'),
    middleName: pick('middleName'),
    lastName: pick('lastName'),
    suffix: pick('suffix'),
    gender: pick('gender'),
    living: pick('living'),
    profileMediaId: pick('profileMediaId'),
    nicknames: unique([...keep.nicknames, ...remove.nicknames]),
    alternateNames: [],
    events,
    citations: mergeCitations([...keep.citations, ...remove.citations], sameAs),
    biography: unique([keep.biography.trim(), remove.biography.trim()]).join('\n\n'),
    mediaIds: unique([...keep.mediaIds, ...remove.mediaIds])
  }
  const finalName = fullName(merged)
  merged.alternateNames = unique([...keep.alternateNames, ...remove.alternateNames, ...names]).filter(
    (n) => n !== finalName && n !== 'Unknown'
  )

  tree.persons[keepId] = merged
  delete tree.persons[removeId]
  if (tree.info.tree.homePersonId === removeId) tree.info.tree.homePersonId = keepId
  moveFamilies(tree, keepId, removeId)
  tidyFamilies(tree, keepId)
  assertNoLoop(tree, keepId)
}

const unique = <T>(items: T[]): T[] => [...new Set(items)].filter((item) => item !== '')

/** Combines events. A repeat is dropped, and `sameAs` says which event replaced it. */
function mergeEvents(keep: Person, remove: Person, choices: Choices) {
  const events: LifeEvent[] = []
  const sameAs = new Map<Id, Id>()
  const add = (event: LifeEvent) => {
    const same = events.find((e) => e.type === event.type && covers(e, event))
    if (same) sameAs.set(event.id, same.id)
    else events.push(event)
  }
  // The first birth, death and so on is the one shown, so chosen ones go in first.
  for (const type of VITAL_TYPES) {
    const chosen = firstEvent(choices[type] === 'keep' ? keep : remove, type)
    if (chosen) add(chosen)
  }
  for (const event of [...keep.events, ...remove.events]) if (!events.includes(event)) add(event)
  return { events, sameAs }
}

/** Whether the first event already says everything the second one does. */
function covers(a: LifeEvent, b: LifeEvent): boolean {
  return (['label', 'date', 'place', 'notes'] as const).every((f) => b[f] === '' || a[f].toLowerCase() === b[f].toLowerCase())
}

function mergeCitations(citations: Citation[], sameAs: Map<Id, Id>): Citation[] {
  const moved = citations.map((c) => ({ ...c, eventId: c.eventId && (sameAs.get(c.eventId) ?? c.eventId) }))
  return moved.filter(
    (c, i) => moved.findIndex((o) => o.sourceId === c.sourceId && o.eventId === c.eventId && o.detail === c.detail) === i
  )
}

function moveFamilies(tree: Tree, keepId: Id, removeId: Id): void {
  for (const union of Object.values(tree.unions)) {
    if (union.partnerIds.includes(removeId)) {
      if (union.partnerIds.includes(keepId)) throw new Error('These two are recorded as a couple, so they cannot be merged.')
      union.partnerIds = union.partnerIds.map((p) => (p === removeId ? keepId : p))
    }
    const link = union.children.find((c) => c.personId === removeId)
    if (!link) continue
    if (union.children.some((c) => c.personId === keepId)) union.children = union.children.filter((c) => c !== link)
    else link.personId = keepId
  }
}

/** Joins families that the merge has turned into the same one. */
function tidyFamilies(tree: Tree, id: Id): void {
  const families = () => Object.values(tree.unions)
  const couple = (u: Union) => (u.partnerIds.length === 2 ? [...u.partnerIds].sort().join('|') : '')

  for (const union of families()) {
    if (!tree.unions[union.id] || !union.partnerIds.includes(id) || !couple(union)) continue
    for (const other of families()) {
      if (other.id !== union.id && couple(other) === couple(union)) joinUnions(tree, union, other)
    }
  }

  // "Father and unknown" adds nothing for a child who also has "father and mother".
  for (const full of families().filter((u) => u.partnerIds.length === 2)) {
    for (const part of families()) {
      const within = part.partnerIds.length < 2 && part.partnerIds.every((p) => full.partnerIds.includes(p))
      const involved = part.partnerIds.includes(id) || part.children.some((c) => c.personId === id)
      if (!tree.unions[full.id] || !tree.unions[part.id] || !within || !involved) continue
      const repeated = part.children.filter((c) => full.children.some((f) => f.personId === c.personId))
      if (repeated.length === 0) continue
      // Children recorded as full siblings of a repeated child belong with them.
      if (part.partnerIds.length === 0 || repeated.length === part.children.length) joinUnions(tree, full, part)
      else part.children = part.children.filter((c) => !repeated.includes(c))
    }
  }
}

function joinUnions(tree: Tree, into: Union, from: Union): void {
  for (const child of from.children) {
    if (!into.children.some((c) => c.personId === child.personId)) into.children.push(child)
  }
  if (into.status === 'unknown') into.status = from.status
  const lost: string[] = []
  for (const [field, name] of [['marriageDate', 'Marriage date'], ['marriagePlace', 'Marriage place'], ['endDate', 'End date']] as const) {
    if (!into[field]) into[field] = from[field]
    else if (from[field] && from[field] !== into[field]) lost.push(`${name} in the merged record: ${from[field]}`)
  }
  into.notes = unique([into.notes, from.notes, ...lost]).join('\n')
  for (const person of Object.values(tree.persons)) {
    for (const citation of person.citations) if (citation.eventId === from.id) citation.eventId = into.id
  }
  delete tree.unions[from.id]
}

function assertNoLoop(tree: Tree, id: Id): void {
  const seen = new Set<Id>([id])
  for (const personId of seen) {
    for (const union of Object.values(tree.unions)) {
      if (!union.partnerIds.includes(personId)) continue
      for (const child of union.children) {
        if (child.personId === id) throw new Error('One of these is an ancestor of the other, so they cannot be merged.')
        seen.add(child.personId)
      }
    }
  }
}
