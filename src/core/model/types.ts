/** Everything stored in a tree. Plain JSON only, so it can be saved, exported and shared as is. */

export type Id = string

export type Gender = 'male' | 'female' | 'other' | 'unknown'

/** 'auto' works it out from dates; the other two are manual overrides. */
export type LivingSetting = 'auto' | 'living' | 'deceased'

export type EventType =
  | 'birth'
  | 'christening'
  | 'death'
  | 'burial'
  | 'occupation'
  | 'residence'
  | 'education'
  | 'immigration'
  | 'military'
  | 'custom'

export interface LifeEvent {
  id: Id
  type: EventType
  /** Name of a custom event, or a detail such as the job title. */
  label: string
  /** As typed, e.g. "ABT 1890". Read it with parseDate(). */
  date: string
  place: string
  notes: string
}

export interface Citation {
  id: Id
  sourceId: Id
  /** The event it proves, or the union if it proves a marriage. Null means the person in general. */
  eventId: Id | null
  detail: string
}

export interface Person {
  id: Id
  firstName: string
  middleName: string
  lastName: string
  suffix: string
  nicknames: string[]
  alternateNames: string[]
  gender: Gender
  living: LivingSetting
  events: LifeEvent[]
  citations: Citation[]
  biography: string
  mediaIds: Id[]
  profileMediaId: Id | null
}

export type UnionStatus = 'married' | 'partners' | 'separated' | 'divorced' | 'unknown'

export type ChildRelation = 'biological' | 'adopted' | 'step' | 'foster' | 'unknown'

export interface ChildLink {
  personId: Id
  relation: ChildRelation
}

/** One couple (or one known parent) and the children of that relationship. */
export interface Union {
  id: Id
  partnerIds: Id[]
  status: UnionStatus
  marriageDate: string
  marriagePlace: string
  /** Date of the separation or divorce. */
  endDate: string
  notes: string
  children: ChildLink[]
}

export interface Source {
  id: Id
  title: string
  url: string
  notes: string
}

export interface Media {
  id: Id
  fileName: string
  originalName: string
  mimeType: string
  title: string
  date: string
  notes: string
}

/** Single record with this fixed id, so it saves the same way as everything else. */
export interface TreeInfo {
  id: 'tree'
  name: string
  homePersonId: Id | null
}

export interface Tree {
  persons: Record<Id, Person>
  unions: Record<Id, Union>
  sources: Record<Id, Source>
  media: Record<Id, Media>
  info: Record<'tree', TreeInfo>
}

export type TableName = keyof Tree

export const TABLES: readonly TableName[] = ['persons', 'unions', 'sources', 'media', 'info']

export type RecordChange = { table: TableName; id: Id } & (
  | { kind: 'put'; data: unknown }
  | { kind: 'delete' }
)

export function emptyTree(): Tree {
  return {
    persons: {},
    unions: {},
    sources: {},
    media: {},
    info: { tree: { id: 'tree', name: 'My Family Tree', homePersonId: null } }
  }
}
