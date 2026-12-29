import { GENDER_NAMES, EVENT_NAMES, LIVING_NAMES, RELATION_NAMES, STATUS_NAMES } from './labels'
import { emptyTree, type Id, type Tree } from './types'

/** Makes any tree read from a file safe to use, whatever is wrong with the file. */

type Raw = Record<string, unknown>

const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const idOrNull = (value: unknown): Id | null => (typeof value === 'string' && value ? value : null)
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v) => typeof v === 'string' && v !== '') : [])
const objects = (value: unknown): Raw[] => (Array.isArray(value) ? value.filter(isObject) : [])
const oneOf = <T extends string>(value: unknown, names: Record<T, string>, otherwise: T): T =>
  typeof value === 'string' && Object.hasOwn(names, value) ? (value as T) : otherwise

/** Rebuilds a tree from untrusted data, field by field. */
export function readTree(data: unknown): Tree {
  if (!isObject(data) || !isObject(data.persons) || !isObject(data.unions)) throw new Error('This file has no family tree in it.')
  const tree = emptyTree()
  const each = (table: unknown, add: (id: Id, record: Raw) => void) => {
    if (!isObject(table)) return
    for (const [id, record] of Object.entries(table)) if (id && id !== '__proto__' && isObject(record)) add(id, record)
  }

  each(data.persons, (id, p) => {
    tree.persons[id] = {
      id,
      firstName: text(p.firstName),
      middleName: text(p.middleName),
      lastName: text(p.lastName),
      suffix: text(p.suffix),
      nicknames: texts(p.nicknames),
      alternateNames: texts(p.alternateNames),
      gender: oneOf(p.gender, GENDER_NAMES, 'unknown'),
      living: oneOf(p.living, LIVING_NAMES, 'auto'),
      events: objects(p.events)
        .filter((e) => idOrNull(e.id))
        .map((e) => ({
          id: text(e.id),
          type: oneOf(e.type, EVENT_NAMES, 'custom'),
          label: text(e.label),
          date: text(e.date),
          place: text(e.place),
          notes: text(e.notes)
        })),
      citations: objects(p.citations)
        .filter((c) => idOrNull(c.id))
        .map((c) => ({ id: text(c.id), sourceId: text(c.sourceId), eventId: idOrNull(c.eventId), detail: text(c.detail) })),
      biography: text(p.biography),
      mediaIds: texts(p.mediaIds),
      profileMediaId: idOrNull(p.profileMediaId)
    }
  })
  each(data.unions, (id, u) => {
    tree.unions[id] = {
      id,
      partnerIds: texts(u.partnerIds),
      status: oneOf(u.status, STATUS_NAMES, 'unknown'),
      marriageDate: text(u.marriageDate),
      marriagePlace: text(u.marriagePlace),
      endDate: text(u.endDate),
      notes: text(u.notes),
      children: objects(u.children).map((c) => ({ personId: text(c.personId), relation: oneOf(c.relation, RELATION_NAMES, 'unknown') }))
    }
  })
  each(data.sources, (id, s) => {
    tree.sources[id] = { id, title: text(s.title), url: text(s.url), notes: text(s.notes) }
  })
  each(data.media, (id, m) => {
    tree.media[id] = {
      id,
      fileName: text(m.fileName),
      originalName: text(m.originalName),
      mimeType: text(m.mimeType),
      title: text(m.title),
      date: text(m.date),
      notes: text(m.notes)
    }
  })
  const info = isObject(data.info) && isObject(data.info.tree) ? data.info.tree : {}
  tree.info.tree = { id: 'tree', name: text(info.name) || tree.info.tree.name, homePersonId: idOrNull(info.homePersonId) }
  repairLinks(tree)
  return tree
}

/** Removes links that lead nowhere or make someone their own ancestor. Returns how many family links went. */
export function repairLinks(tree: Tree): number {
  let removed = 0
  for (const union of Object.values(tree.unions)) {
    const before = union.partnerIds.length + union.children.length
    union.partnerIds = [...new Set(union.partnerIds)].filter((id) => tree.persons[id]).slice(0, 2)
    const seen = new Set(union.partnerIds)
    union.children = union.children.filter(({ personId }) => tree.persons[personId] && !seen.has(personId) && seen.add(personId))
    removed += before - union.partnerIds.length - union.children.length
  }
  removed += breakLoops(tree)

  for (const union of Object.values(tree.unions)) {
    if (union.partnerIds.length + union.children.length < 2) delete tree.unions[union.id]
  }
  for (const person of Object.values(tree.persons)) {
    const events = new Set(person.events.map((e) => e.id))
    person.citations = person.citations.filter((c) => tree.sources[c.sourceId])
    for (const c of person.citations) if (c.eventId && !events.has(c.eventId) && !tree.unions[c.eventId]) c.eventId = null
    person.mediaIds = [...new Set(person.mediaIds)].filter((id) => tree.media[id])
    if (person.profileMediaId && !tree.media[person.profileMediaId]) person.profileMediaId = null
  }
  const { info } = tree
  if (info.tree.homePersonId && !tree.persons[info.tree.homePersonId]) info.tree.homePersonId = null
  return removed
}

/** Follows every line downwards. A child already on the line above is a loop, so that link goes. */
function breakLoops(tree: Tree): number {
  const below = new Map<Id, { unionId: Id; childId: Id }[]>()
  for (const union of Object.values(tree.unions)) {
    for (const parentId of union.partnerIds) {
      const list = below.get(parentId) ?? []
      list.push(...union.children.map((c) => ({ unionId: union.id, childId: c.personId })))
      below.set(parentId, list)
    }
  }
  let removed = 0
  const state = new Map<Id, 'open' | 'done'>()
  for (const start of Object.keys(tree.persons)) {
    if (state.has(start)) continue
    // A list rather than recursion, so a very long line cannot overflow.
    const line = [{ id: start, next: 0 }]
    state.set(start, 'open')
    while (line.length > 0) {
      const top = line.at(-1)!
      const link = below.get(top.id)?.[top.next++]
      if (!link) {
        state.set(top.id, 'done')
        line.pop()
      } else if (state.get(link.childId) === 'open') {
        const union = tree.unions[link.unionId]!
        const kept = union.children.filter((c) => c.personId !== link.childId)
        removed += union.children.length - kept.length
        union.children = kept
      } else if (!state.has(link.childId)) {
        state.set(link.childId, 'open')
        line.push({ id: link.childId, next: 0 })
      }
    }
  }
  return removed
}
