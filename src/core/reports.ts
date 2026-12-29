import { isLiving } from './dates/living'
import { fatherFirst, mainParents } from './layout/cards'
import { fullName } from './model/edits'
import { birthYear, childrenOf, findEvent, lifespan, parentUnions, partnerIn, partnerUnions } from './model/family'
import { STATUS_NAMES, eventTitle } from './model/labels'
import type { EventType, Id, Person, Tree, Union } from './model/types'

export type Block =
  | { type: 'heading'; text: string }
  | { type: 'text'; text: string }
  | { type: 'table'; head: string[]; rows: string[][] }
  /** One person in a numbered list. */
  | { type: 'person'; number: string; indent: number; name: string; lines: string[] }

export interface Report {
  title: string
  subtitle: string
  blocks: Block[]
}

/** Whether a report is about one person or the whole tree. */
export const REPORTS = {
  family: { name: 'Family sheet', about: 'person', summary: 'One person with their parents, partners, children and sources.' },
  ancestors: { name: 'Ancestors', about: 'person', summary: 'Everyone they descend from, numbered by generation.' },
  descendants: { name: 'Descendants', about: 'person', summary: 'Children, grandchildren and so on, with partners.' },
  everyone: { name: 'List of everyone', about: 'tree', summary: 'Every person in the tree, by last name.' },
  missing: { name: 'Missing details', about: 'tree', summary: 'Who has no dates, parents or sources yet.' },
  sources: { name: 'Sources', about: 'tree', summary: 'Every source and who it is used for.' }
} as const

export type ReportType = keyof typeof REPORTS

/** Longer lines than this only come from repeated ancestors. */
const MAX_GENERATIONS = 40

export function makeReport(tree: Tree, type: ReportType, personId: Id): Report {
  const person = tree.persons[personId]
  const subtitle = REPORTS[type].about === 'person' && person ? `${fullName(person)}, ${lifespan(person)}` : tree.info.tree.name
  const blocks = { family, ancestors, descendants, everyone, missing, sources }[type](tree, personId)
  return { title: REPORTS[type].name, subtitle, blocks }
}

const nameOf = (tree: Tree, id: Id | undefined) => (id && tree.persons[id] ? fullName(tree.persons[id]) : 'Not known')
const withDates = (person: Person) => `${fullName(person)} (${lifespan(person)})`

function eventText(person: Person, type: EventType): string {
  const event = findEvent(person, type)
  return event ? [event.date, event.place].filter(Boolean).join(', ') || 'Date unknown' : ''
}

/** Birth, death and so on, each on a line. */
function vitalLines(person: Person): string[] {
  const lines: string[] = []
  const add = (word: string, type: EventType) => {
    const text = eventText(person, type)
    if (text) lines.push(`${word}: ${text}`)
    return text !== ''
  }
  if (!add('Born', 'birth')) add('Baptised', 'christening')
  if (!add('Died', 'death')) add('Buried', 'burial')
  if (lines.length === 0 && isLiving(person) && person.living === 'living') lines.push('Living')
  return lines
}

function unionText(union: Union): string {
  const when = [union.marriageDate, union.marriagePlace].filter(Boolean).join(', ')
  const status = union.status === 'unknown' ? '' : STATUS_NAMES[union.status]
  // The date kept with a couple is their marriage, so it must not read as the date they parted.
  const ended = union.status === 'divorced' || union.status === 'separated'
  const parts = ended ? [when && `married ${when}`, [status.toLowerCase(), union.endDate].filter(Boolean).join(' ')] : [[status, when].filter(Boolean).join(' ')]
  const text = parts.filter(Boolean).join(', ')
  return text && text[0]!.toUpperCase() + text.slice(1)
}

function family(tree: Tree, id: Id): Block[] {
  const person = tree.persons[id]
  if (!person) return []
  const blocks: Block[] = []
  const table = (head: string[], rows: string[][]) => rows.length > 0 && blocks.push({ type: 'table', head, rows })

  const events = person.events.map((e) => [eventTitle(e), [e.type !== 'custom' && e.label, e.date].filter(Boolean).join(', '), e.place, e.notes])
  const names = [
    ['Also known as', [...person.nicknames, ...person.alternateNames].join(', ')],
    ['Parents', parentUnions(tree, id).map((u) => u.partnerIds.map((p) => nameOf(tree, p)).join(' and ')).filter(Boolean).join('; ')]
  ].filter(([, text]) => text)
  if (names.length > 0) table(['', ''], names as string[][])
  if (events.length > 0) blocks.push({ type: 'heading', text: 'Life events' })
  table(['Event', 'Date', 'Place', 'Notes'], events)

  for (const union of partnerUnions(tree, id)) {
    const partner = tree.persons[partnerIn(union, id) ?? '']
    blocks.push({ type: 'heading', text: partner ? `Family with ${fullName(partner)}` : 'Family with a partner not known' })
    const about = [unionText(union), ...(partner ? vitalLines(partner).map((l) => `${partner.firstName || 'Partner'} – ${l}`) : []), union.notes]
    for (const text of about.filter(Boolean)) blocks.push({ type: 'text', text })
    const rows = childrenOf(tree, union).map((c) => [
      fullName(c),
      eventText(c, 'birth') || eventText(c, 'christening'),
      eventText(c, 'death') || eventText(c, 'burial'),
      partnerUnions(tree, c.id).map((u) => partnerIn(u, c.id)).filter(Boolean).map((p) => nameOf(tree, p)).join(', ')
    ])
    table(['Child', 'Born', 'Died', 'Partner'], rows)
  }
  if (person.biography) blocks.push({ type: 'heading', text: 'Life sketch' }, ...person.biography.split(/\n{2,}/).map((text): Block => ({ type: 'text', text })))
  if (person.citations.length > 0) {
    blocks.push({ type: 'heading', text: 'Sources' })
    table(['Source', 'Detail', 'Web link'], person.citations.map((c) => {
      const source = tree.sources[c.sourceId]
      const event = person.events.find((e) => e.id === c.eventId)
      const fact = event ? eventTitle(event) : c.eventId ? 'Marriage' : ''
      return [source?.title ?? '', [fact, c.detail].filter(Boolean).join(': '), source?.url ?? '']
    }))
  }
  return blocks
}

/** Numbered the standard way: a father is twice his child's number, and a mother is one more. */
function ancestors(tree: Tree, id: Id): Block[] {
  const blocks: Block[] = []
  const first = new Map<Id, string>()
  let row: { id: Id; number: bigint }[] = [{ id, number: 1n }]
  for (let generation = 1; row.length > 0 && generation <= MAX_GENERATIONS; generation++) {
    blocks.push({ type: 'heading', text: `Generation ${generation}${GENERATION_NAMES[generation] ? `: ${GENERATION_NAMES[generation]}` : ''}` })
    const next: typeof row = []
    for (const { id: personId, number } of row) {
      const person = tree.persons[personId]!
      const seen = first.get(personId)
      blocks.push({ type: 'person', number: `${number}`, indent: 0, name: fullName(person), lines: seen ? [`Same person as number ${seen}`] : vitalLines(person) })
      if (seen) continue
      first.set(personId, `${number}`)
      const union = mainParents(tree, personId)
      if (!union) continue
      const parents = fatherFirst(tree, union).filter((p): p is Id => Boolean(p && tree.persons[p]))
      const loneMother = parents.length === 1 && tree.persons[parents[0]!]!.gender === 'female'
      parents.forEach((parentId, i) => next.push({ id: parentId, number: number * 2n + BigInt(loneMother ? 1 : i) }))
    }
    row = next
  }
  return blocks
}

const GENERATION_NAMES: Record<number, string> = { 2: 'parents', 3: 'grandparents', 4: 'great-grandparents' }

function descendants(tree: Tree, id: Id): Block[] {
  const blocks: Block[] = []
  const first = new Map<Id, string>()
  // A list rather than recursion, so long lines cannot overflow.
  const waiting = [{ id, number: '1', depth: 0 }]
  while (waiting.length > 0) {
    const { id: personId, number, depth } = waiting.pop()!
    const person = tree.persons[personId]!
    const seen = first.get(personId)
    const unions = seen ? [] : partnerUnions(tree, personId)
    const partners = unions.flatMap((union) => {
      const partner = tree.persons[partnerIn(union, personId) ?? '']
      return partner ? [[`With ${withDates(partner)}`, unionText(union)].filter(Boolean).join('. ')] : []
    })
    blocks.push({
      type: 'person', number, indent: depth, name: fullName(person),
      lines: seen ? [`Already listed as number ${seen}`] : [...vitalLines(person), ...partners]
    })
    if (seen) continue
    first.set(personId, number)
    const children = unions.flatMap((u) => childrenOf(tree, u))
    children.map((c, i) => ({ id: c.id, number: `${number}.${i + 1}`, depth: depth + 1 })).reverse().forEach((c) => waiting.push(c))
  }
  return blocks
}

function everyoneSorted(tree: Tree): Person[] {
  const compare = new Intl.Collator().compare
  return Object.values(tree.persons).sort(
    (a, b) => compare(a.lastName || '\uffff', b.lastName || '\uffff') || compare(a.firstName, b.firstName) || (birthYear(a) ?? 9999) - (birthYear(b) ?? 9999)
  )
}

const lastFirst = (p: Person) => [p.lastName, [p.firstName, p.middleName, p.suffix].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'Unknown'

function everyone(tree: Tree): Block[] {
  const rows = everyoneSorted(tree).map((p) => [
    lastFirst(p),
    eventText(p, 'birth') || eventText(p, 'christening'),
    eventText(p, 'death') || eventText(p, 'burial') || (p.living === 'living' ? 'Living' : '')
  ])
  return [{ type: 'text', text: `${rows.length.toLocaleString()} people` }, { type: 'table', head: ['Name', 'Born', 'Died'], rows }]
}

function missing(tree: Tree): Block[] {
  const rows = everyoneSorted(tree).flatMap((p) => {
    // Hidden or living people are not research to do.
    if (p.living === 'living') return []
    const birth = findEvent(p, 'birth') ?? findEvent(p, 'christening')
    const gaps = [
      !birth?.date && 'birth date',
      !birth?.place && 'birth place',
      !isLiving(p) && !(findEvent(p, 'death') ?? findEvent(p, 'burial'))?.date && 'death date',
      parentUnions(tree, p.id).every((u) => u.partnerIds.length === 0) ? 'parents' : parentUnions(tree, p.id).every((u) => u.partnerIds.length < 2) && 'one parent',
      p.citations.length === 0 && 'sources'
    ].filter(Boolean)
    return gaps.length > 0 ? [[lastFirst(p), lifespan(p), gaps.join(', ')]] : []
  })
  if (rows.length === 0) return [{ type: 'text', text: 'Nothing is missing.' }]
  return [{ type: 'text', text: `${rows.length.toLocaleString()} people have something missing.` }, { type: 'table', head: ['Name', 'Dates', 'Missing'], rows }]
}

function sources(tree: Tree): Block[] {
  const users = new Map<Id, Set<string>>()
  for (const person of everyoneSorted(tree)) {
    for (const { sourceId } of person.citations) users.set(sourceId, (users.get(sourceId) ?? new Set()).add(fullName(person)))
  }
  const rows = Object.values(tree.sources)
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((s) => [s.title, [s.url, s.notes].filter(Boolean).join('\n'), [...(users.get(s.id) ?? [])].join(', ') || 'Not used'])
  return rows.length === 0 ? [{ type: 'text', text: 'No sources yet.' }] : [{ type: 'table', head: ['Source', 'Details', 'Used for'], rows }]
}
