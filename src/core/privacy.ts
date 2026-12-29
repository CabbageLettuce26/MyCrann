import { isLiving } from './dates/living'
import type { Id, Person, Tree } from './model/types'

/** A copy where living people keep only their name, gender and family links. */
export function hideLiving(tree: Tree, currentYear?: number): Tree {
  const living = new Set(Object.values(tree.persons).filter((p) => isLiving(p, currentYear)).map((p) => p.id))
  const persons: Record<Id, Person> = {}
  for (const person of Object.values(tree.persons)) {
    persons[person.id] = living.has(person.id)
      ? {
          ...person,
          nicknames: [],
          alternateNames: [],
          living: 'living',
          events: [],
          citations: [],
          biography: '',
          mediaIds: [],
          profileMediaId: null
        }
      : person
  }
  const unions = { ...tree.unions }
  for (const union of Object.values(unions)) {
    if (!union.partnerIds.some((id) => living.has(id))) continue
    unions[union.id] = { ...union, marriageDate: '', marriagePlace: '', endDate: '', notes: '' }
    // A late husband's marriage record would still give the details away.
    for (const id of union.partnerIds) {
      persons[id] = { ...persons[id]!, citations: persons[id]!.citations.filter((c) => c.eventId !== union.id) }
    }
  }

  // Only files and sources used by the dead, and never a photo that shows someone living too.
  const all = Object.values(tree.persons)
  const private_ = new Set(all.filter((p) => living.has(p.id)).flatMap((p) => p.mediaIds))
  const shown = new Set(all.filter((p) => !living.has(p.id)).flatMap((p) => p.mediaIds).filter((id) => !private_.has(id)))
  for (const person of Object.values(persons)) {
    const mediaIds = person.mediaIds.filter((id) => shown.has(id))
    const profileMediaId = person.profileMediaId && shown.has(person.profileMediaId) ? person.profileMediaId : null
    persons[person.id] = { ...person, mediaIds, profileMediaId }
  }
  const cited = new Set(Object.values(persons).flatMap((p) => p.citations.map((c) => c.sourceId)))
  const only = <T extends { id: Id }>(records: Record<Id, T>, ids: Set<Id>) =>
    Object.fromEntries(Object.entries(records).filter(([id]) => ids.has(id)))
  return { ...tree, persons, unions, media: only(tree.media, shown), sources: only(tree.sources, cited) }
}
