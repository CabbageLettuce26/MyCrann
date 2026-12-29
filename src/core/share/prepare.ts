import { isLiving } from '../dates/living'
import type { Id, Media, Tree } from '../model/types'
import { hideLiving } from '../privacy'

export interface ShareChoices {
  hideLiving: boolean
  photos: boolean
  /** Life stories, notes and sources, which are free text and may mention anyone. */
  stories: boolean
}

/** The copy of the tree that visitors get. Nothing left out here can be found in it. */
export function shareTree(tree: Tree, choices: ShareChoices, currentYear?: number): Tree {
  const living = new Set(Object.values(tree.persons).filter((p) => isLiving(p, currentYear)).map((p) => p.id))
  const shown = choices.hideLiving ? hideLiving(tree, currentYear) : tree
  const persons: Tree['persons'] = {}
  const unions: Tree['unions'] = {}
  const media: Record<Id, Media> = {}
  const sources: Tree['sources'] = {}

  for (const person of Object.values(shown.persons)) {
    const mediaIds = choices.photos ? person.mediaIds.filter((id) => shown.media[id]?.mimeType.startsWith('image/')) : []
    for (const id of mediaIds) {
      const { title, date, notes, fileName, mimeType } = shown.media[id]!
      // The original file name often says more than was meant.
      media[id] = { id, fileName, mimeType, originalName: '', title, date, notes: choices.stories ? notes : '' }
    }
    const citations = choices.stories ? person.citations.filter((c) => shown.sources[c.sourceId]) : []
    for (const { sourceId } of citations) sources[sourceId] = shown.sources[sourceId]!
    persons[person.id] = {
      ...person,
      mediaIds,
      profileMediaId: person.profileMediaId && mediaIds.includes(person.profileMediaId) ? person.profileMediaId : null,
      citations,
      biography: choices.stories ? person.biography : '',
      events: choices.stories ? person.events : person.events.map((e) => ({ ...e, notes: '' }))
    }
  }
  for (const union of Object.values(shown.unions)) {
    const isPrivate = choices.hideLiving && union.partnerIds.some((id) => living.has(id))
    unions[union.id] = {
      ...union,
      notes: choices.stories ? union.notes : '',
      // A separation or an adoption is as private as a date.
      status: isPrivate ? 'unknown' : union.status,
      children: union.children.map((c) => (choices.hideLiving && living.has(c.personId) ? { ...c, relation: 'unknown' } : c))
    }
  }
  return { info: shown.info, persons, unions, media, sources }
}
