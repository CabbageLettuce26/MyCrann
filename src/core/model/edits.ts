import type {
  ChildRelation,
  Citation,
  EventType,
  Id,
  LifeEvent,
  Media,
  Person,
  Source,
  Tree,
  Union
} from './types'

/**
 * Edits to a tree. Each one changes the draft it is given, so call them inside
 * applyEdit(), which makes the edit undoable.
 */

export const newId = (): Id => crypto.randomUUID()

export function newEvent(type: EventType, fields: Partial<LifeEvent> = {}): LifeEvent {
  return { id: newId(), type, label: '', date: '', place: '', notes: '', ...fields }
}

export function addPerson(tree: Tree, fields: Partial<Person> = {}): Id {
  const id = fields.id ?? newId()
  tree.persons[id] = {
    firstName: '',
    middleName: '',
    lastName: '',
    suffix: '',
    nicknames: [],
    alternateNames: [],
    gender: 'unknown',
    living: 'auto',
    events: [],
    citations: [],
    biography: '',
    mediaIds: [],
    profileMediaId: null,
    ...fields,
    id
  }
  return id
}

export function updatePerson(tree: Tree, id: Id, fields: Partial<Omit<Person, 'id'>>): void {
  Object.assign(getPerson(tree, id), fields)
}

/** Removes the person and every link to them. Unions left linking nobody are removed too. */
export function deletePerson(tree: Tree, id: Id): void {
  getPerson(tree, id)
  delete tree.persons[id]
  for (const union of Object.values(tree.unions)) {
    const linked =
      union.partnerIds.includes(id) || union.children.some((c) => c.personId === id)
    if (!linked) continue
    union.partnerIds = union.partnerIds.filter((p) => p !== id)
    union.children = union.children.filter((c) => c.personId !== id)
    dropIfPointless(tree, union)
  }
  if (tree.info.tree.homePersonId === id) tree.info.tree.homePersonId = null
}

export function addUnion(tree: Tree, partnerIds: Id[], fields: Partial<Union> = {}): Id {
  if (partnerIds.length < 1 || partnerIds.length > 2) {
    throw new Error('A relationship needs one or two partners.')
  }
  if (partnerIds[0] === partnerIds[1]) throw new Error('A person cannot be their own partner.')
  partnerIds.forEach((p) => getPerson(tree, p))
  const id = fields.id ?? newId()
  tree.unions[id] = {
    status: 'unknown',
    marriageDate: '',
    marriagePlace: '',
    endDate: '',
    notes: '',
    children: [],
    ...fields,
    id,
    partnerIds: [...partnerIds]
  }
  return id
}

export function updateUnion(
  tree: Tree,
  id: Id,
  fields: Partial<Omit<Union, 'id' | 'partnerIds' | 'children'>>
): void {
  Object.assign(getUnion(tree, id), fields)
}

/** Fills the empty place in a one-parent union. */
export function addPartner(tree: Tree, unionId: Id, personId: Id): void {
  const union = getUnion(tree, unionId)
  getPerson(tree, personId)
  if (union.partnerIds.length >= 2) throw new Error('This relationship already has two partners.')
  if (union.partnerIds.includes(personId)) throw new Error('Already a partner here.')
  for (const child of union.children) assertNotOwnAncestor(tree, personId, child.personId)
  union.partnerIds.push(personId)
}

export function addChild(
  tree: Tree,
  unionId: Id,
  childId: Id,
  relation: ChildRelation = 'biological'
): void {
  const union = getUnion(tree, unionId)
  getPerson(tree, childId)
  if (union.children.some((c) => c.personId === childId)) {
    throw new Error('Already a child of this relationship.')
  }
  for (const parentId of union.partnerIds) assertNotOwnAncestor(tree, parentId, childId)
  union.children.push({ personId: childId, relation })
}

export function removeChild(tree: Tree, unionId: Id, childId: Id): void {
  const union = getUnion(tree, unionId)
  union.children = union.children.filter((c) => c.personId !== childId)
  dropIfPointless(tree, union)
}

export function deleteUnion(tree: Tree, id: Id): void {
  getUnion(tree, id)
  delete tree.unions[id]
}

export function setHomePerson(tree: Tree, id: Id | null): void {
  if (id !== null) getPerson(tree, id)
  tree.info.tree.homePersonId = id
}

export function fullName(person: Person): string {
  const name = [person.firstName, person.middleName, person.lastName, person.suffix]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ')
  return name || 'Unknown'
}

function getPerson(tree: Tree, id: Id): Person {
  const person = tree.persons[id]
  if (!person) throw new Error('That person is not in the tree.')
  return person
}

function getUnion(tree: Tree, id: Id): Union {
  const union = tree.unions[id]
  if (!union) throw new Error('That relationship is not in the tree.')
  return union
}

/** A union still means something if it joins a couple, a parent and child, or siblings. */
function dropIfPointless(tree: Tree, union: Union): void {
  if (union.partnerIds.length + union.children.length < 2) delete tree.unions[union.id]
}

/** Stops loops, which would break every chart. */
function assertNotOwnAncestor(tree: Tree, parentId: Id, childId: Id): void {
  if (parentId === childId) throw new Error('That would make someone their own ancestor.')
  const unions = Object.values(tree.unions)
  // Most new children have no family of their own yet, so there is nothing to follow.
  if (!unions.some((u) => u.partnerIds.includes(childId))) return
  const childrenOf = new Map<Id, Id[]>()
  for (const union of unions) {
    for (const partner of union.partnerIds) {
      const list = childrenOf.get(partner) ?? []
      list.push(...union.children.map((c) => c.personId))
      childrenOf.set(partner, list)
    }
  }
  const seen = new Set<Id>()
  const queue = [childId]
  while (queue.length > 0) {
    const id = queue.pop()!
    if (id === parentId) throw new Error('That would make someone their own ancestor.')
    if (seen.has(id)) continue
    seen.add(id)
    queue.push(...(childrenOf.get(id) ?? []))
  }
}

/** The relationship joining exactly these two people, if there is one. */
export function findCouple(tree: Tree, a: Id, b: Id): Union | undefined {
  return Object.values(tree.unions).find(
    (u) => u.partnerIds.length === 2 && u.partnerIds.includes(a) && u.partnerIds.includes(b)
  )
}

export function addSpouse(tree: Tree, personId: Id, spouseId: Id, fields: Partial<Union> = {}): Id {
  if (findCouple(tree, personId, spouseId)) throw new Error('They are already recorded as a couple.')
  return addUnion(tree, [personId, spouseId], fields)
}

/**
 * Adds a parent. With a unionId, they join the parent already there, and only
 * this child moves unless wholeFamily is set. Without one, a new set of parents is made.
 */
export function addParent(
  tree: Tree,
  childId: Id,
  parentId: Id,
  options: { unionId?: Id; wholeFamily?: boolean; relation?: ChildRelation } = {}
): void {
  if (!options.unionId) {
    addChild(tree, addUnion(tree, [parentId]), childId, options.relation)
    return
  }
  const union = getUnion(tree, options.unionId)
  const [otherId, second] = union.partnerIds
  if (second) throw new Error('These parents are both known already.')
  const couple = otherId ? findCouple(tree, otherId, parentId) : undefined
  const moving = [...union.children].filter(
    (c) => !otherId || options.wholeFamily || c.personId === childId
  )
  if (!couple && moving.length === union.children.length) {
    addPartner(tree, union.id, parentId)
    return
  }
  const target = couple?.id ?? addUnion(tree, [otherId!, parentId])
  for (const { personId, relation } of moving) {
    removeChild(tree, union.id, personId)
    addChild(tree, target, personId, relation)
  }
}

/** Adds a brother or sister with the same parents, even when no parent is known yet. */
export function addSibling(tree: Tree, personId: Id, siblingId: Id, unionId?: Id): void {
  if (unionId) {
    addChild(tree, unionId, siblingId)
    return
  }
  getPerson(tree, personId)
  getPerson(tree, siblingId)
  if (personId === siblingId) throw new Error('A person cannot be their own sibling.')
  const id = newId()
  tree.unions[id] = {
    id,
    partnerIds: [],
    status: 'unknown',
    marriageDate: '',
    marriagePlace: '',
    endDate: '',
    notes: '',
    children: [personId, siblingId].map((p) => ({ personId: p, relation: 'biological' }))
  }
}

/** Takes one person out of a family. Everyone else in it stays linked. */
export function removeFromUnion(tree: Tree, unionId: Id, personId: Id): void {
  const union = getUnion(tree, unionId)
  union.partnerIds = union.partnerIds.filter((p) => p !== personId)
  union.children = union.children.filter((c) => c.personId !== personId)
  dropIfPointless(tree, union)
}

export function saveEvent(tree: Tree, personId: Id, event: LifeEvent): void {
  const { events } = getPerson(tree, personId)
  const index = events.findIndex((e) => e.id === event.id)
  if (index >= 0) events[index] = event
  else events.push(event)
}

export function deleteEvent(tree: Tree, personId: Id, eventId: Id): void {
  const person = getPerson(tree, personId)
  person.events = person.events.filter((e) => e.id !== eventId)
  // The source is still worth keeping, as proof about the person in general.
  for (const citation of person.citations) {
    if (citation.eventId === eventId) citation.eventId = null
  }
}

export function saveCitation(tree: Tree, personId: Id, citation: Citation, source: Source): void {
  tree.sources[source.id] = source
  const { citations } = getPerson(tree, personId)
  const saved = { ...citation, sourceId: source.id }
  const index = citations.findIndex((c) => c.id === citation.id)
  if (index >= 0) citations[index] = saved
  else citations.push(saved)
}

export function deleteCitation(tree: Tree, personId: Id, citationId: Id): void {
  const person = getPerson(tree, personId)
  const sourceId = person.citations.find((c) => c.id === citationId)?.sourceId
  person.citations = person.citations.filter((c) => c.id !== citationId)
  const used = Object.values(tree.persons).some((p) =>
    p.citations.some((c) => c.sourceId === sourceId)
  )
  if (sourceId && !used) delete tree.sources[sourceId]
}

/** The first picture someone gets becomes their profile photo. */
export function attachMedia(tree: Tree, personId: Id, media: Media[]): void {
  const person = getPerson(tree, personId)
  for (const item of media) {
    tree.media[item.id] = item
    person.mediaIds.push(item.id)
  }
  person.profileMediaId ??= media.find((m) => m.mimeType.startsWith('image/'))?.id ?? null
}

/** The file itself stays in the media folder, so this can always be undone. */
export function detachMedia(tree: Tree, personId: Id, mediaId: Id): void {
  const person = getPerson(tree, personId)
  person.mediaIds = person.mediaIds.filter((m) => m !== mediaId)
  if (person.profileMediaId === mediaId) person.profileMediaId = null
  if (!Object.values(tree.persons).some((p) => p.mediaIds.includes(mediaId))) {
    delete tree.media[mediaId]
  }
}

/** Adds files that are not linked to anyone yet. */
export function addMedia(tree: Tree, media: Media[]): void {
  for (const item of media) tree.media[item.id] = item
}

export function linkMedia(tree: Tree, personId: Id, mediaId: Id): void {
  const { mediaIds } = getPerson(tree, personId)
  if (!mediaIds.includes(mediaId)) mediaIds.push(mediaId)
}

/** Unlinks one person but keeps the file in the gallery. */
export function unlinkMedia(tree: Tree, personId: Id, mediaId: Id): void {
  const person = getPerson(tree, personId)
  person.mediaIds = person.mediaIds.filter((m) => m !== mediaId)
  if (person.profileMediaId === mediaId) person.profileMediaId = null
}

export function deleteMedia(tree: Tree, mediaId: Id): void {
  for (const person of Object.values(tree.persons)) {
    if (person.mediaIds.includes(mediaId) || person.profileMediaId === mediaId) unlinkMedia(tree, person.id, mediaId)
  }
  delete tree.media[mediaId]
}
