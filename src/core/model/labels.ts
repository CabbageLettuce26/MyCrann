import type { ChildRelation, EventType, Gender, LifeEvent, LivingSetting, UnionStatus } from './types'

export const EVENT_NAMES: Record<EventType, string> = {
  birth: 'Birth',
  christening: 'Christening',
  death: 'Death',
  burial: 'Burial',
  occupation: 'Occupation',
  residence: 'Residence',
  education: 'Education',
  immigration: 'Immigration',
  military: 'Military service',
  custom: 'Other event'
}

export const VITAL_TYPES = ['birth', 'christening', 'death', 'burial'] as const satisfies EventType[]

export const isVital = (type: EventType): boolean =>
  (VITAL_TYPES as readonly EventType[]).includes(type)

export const GENDER_NAMES: Record<Gender, string> = {
  male: 'Male',
  female: 'Female',
  other: 'Other',
  unknown: 'Not known'
}

export const STATUS_NAMES: Record<UnionStatus, string> = {
  married: 'Married',
  partners: 'Unmarried partners',
  separated: 'Separated',
  divorced: 'Divorced',
  unknown: 'Not known'
}

export const RELATION_NAMES: Record<ChildRelation, string> = {
  biological: 'Biological',
  adopted: 'Adopted',
  step: 'Step',
  foster: 'Foster',
  unknown: 'Not known'
}

export const LIVING_NAMES: Record<LivingSetting, string> = {
  auto: 'Work it out from dates',
  living: 'Living',
  deceased: 'Deceased'
}

export const eventTitle = (event: LifeEvent): string =>
  event.type === 'custom' && event.label ? event.label : EVENT_NAMES[event.type]
