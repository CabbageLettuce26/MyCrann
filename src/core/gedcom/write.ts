import { formatDate, parseDate } from '../dates/dates'
import { parentUnions, partnerUnions } from '../model/family'
import type { Citation, Id, LifeEvent, Media, Person, Tree, Union } from '../model/types'
import { line } from './lines'
import { EVENT_TAGS, MILITARY, PARTNERS, SEPARATION } from './tags'

export interface GedcomOptions {
  version: string
  now: Date
  /** Where each file will sit next to the GEDCOM file. Files not listed are left out. */
  mediaPaths: ReadonlyMap<Id, string>
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** Writes the tree as GEDCOM 5.5.1, which every family tree program can read. */
export function writeGedcom(tree: Tree, { version, now, mediaPaths }: GedcomOptions): string {
  const out: string[] = []
  const put = (level: number, tag: string, value?: string) => out.push(...line(level, tag, value))
  const putIf = (level: number, tag: string, value: string) => value && put(level, tag, value)
  const link = (level: number, tag: string, xref: string) => out.push(`${level} ${tag} @${xref}@`)
  const number = (letter: string, records: { id: Id }[]) => new Map(records.map((r, i) => [r.id, `${letter}${i + 1}`]))

  const media = Object.values(tree.media).filter((m) => mediaPaths.has(m.id))
  const persons = number('I', Object.values(tree.persons))
  const unions = number('F', Object.values(tree.unions))
  const sources = number('S', Object.values(tree.sources))
  const objects = number('M', media)

  const putDate = (level: number, text: string) => {
    if (!text) return
    const parsed = parseDate(text)
    // Words in brackets are how GEDCOM marks a date nobody can work out.
    put(level, 'DATE', parsed ? formatDate(parsed) : `(${text.replace(/\s*\n\s*/g, ' ')})`)
  }
  const putCitation = (level: number, { sourceId, detail }: Citation) => {
    const xref = sources.get(sourceId)
    if (!xref) return
    link(level, 'SOUR', xref)
    putIf(level + 1, 'PAGE', detail)
  }

  const putEvent = (event: LifeEvent, citations: Citation[]) => {
    const tag = Object.keys(EVENT_TAGS).find((t) => EVENT_TAGS[t] === event.type && !t.startsWith('_')) ?? 'EVEN'
    const valued = tag === 'OCCU' || tag === 'EDUC' || event.type === 'military'
    const isEmpty = !event.date && !event.place
    // "Y" says it happened, when nothing else is known.
    put(1, tag, valued ? event.label : isEmpty && tag !== 'EVEN' && tag !== 'RESI' ? 'Y' : undefined)
    if (event.type === 'military') put(2, 'TYPE', MILITARY)
    else if (!valued) putIf(2, 'TYPE', event.label)
    putDate(2, event.date)
    putIf(2, 'PLAC', event.place)
    putIf(2, 'NOTE', event.notes)
    for (const c of citations) putCitation(2, c)
  }

  const putPerson = (person: Person) => {
    out.push(`0 @${persons.get(person.id)}@ INDI`)
    const { firstName, middleName, lastName, suffix } = person
    const plain = (text: string) => text.replaceAll('/', '-')
    const given = [firstName, middleName].filter(Boolean).join(' ')
    put(1, 'NAME', `${plain(given)} /${plain(lastName)}/ ${plain(suffix)}`.trim())
    putIf(2, 'GIVN', given)
    // Only needed where another reader could not tell the first name from the middle one.
    if (firstName.trim().includes(' ') || (!firstName && middleName)) put(2, '_MIDN', middleName)
    putIf(2, 'SURN', lastName)
    putIf(2, 'NSFX', suffix)
    putIf(2, 'NICK', person.nicknames.join(', '))
    for (const name of person.alternateNames) {
      put(1, 'NAME', name)
      put(2, 'TYPE', 'aka')
    }
    if (person.gender !== 'unknown') put(1, 'SEX', { male: 'M', female: 'F', other: 'X' }[person.gender])
    if (person.living !== 'auto') put(1, '_LIVING', person.living === 'living' ? 'Y' : 'N')
    const events = new Set(person.events.map((e) => e.id))
    for (const event of person.events) putEvent(event, person.citations.filter((c) => c.eventId === event.id))
    if (person.living === 'deceased' && !person.events.some((e) => e.type === 'death')) put(1, 'DEAT', 'Y')
    for (const union of parentUnions(tree, person.id)) {
      link(1, 'FAMC', unions.get(union.id)!)
      const relation = union.children.find((c) => c.personId === person.id)!.relation
      if (relation === 'adopted' || relation === 'foster') put(2, 'PEDI', relation)
    }
    for (const union of partnerUnions(tree, person.id)) link(1, 'FAMS', unions.get(union.id)!)
    for (const c of person.citations) if (!c.eventId || (!events.has(c.eventId) && !unions.has(c.eventId))) putCitation(1, c)
    for (const id of person.mediaIds) {
      if (!objects.has(id)) continue
      link(1, 'OBJE', objects.get(id)!)
      if (person.profileMediaId === id) put(2, '_PRIM', 'Y')
    }
    putIf(1, 'NOTE', person.biography)
  }

  const putUnion = (union: Union) => {
    out.push(`0 @${unions.get(union.id)}@ FAM`)
    // GEDCOM has places for one husband and one wife, but any program copes with either order.
    const [first, second] = union.partnerIds
    const swap = first !== undefined && (tree.persons[first]?.gender === 'female' || (second !== undefined && tree.persons[second]?.gender === 'male' && tree.persons[first]?.gender !== 'male'))
    const [husband, wife] = swap ? [second, first] : [first, second]
    if (husband) link(1, 'HUSB', persons.get(husband)!)
    if (wife) link(1, 'WIFE', persons.get(wife)!)
    for (const { personId, relation } of union.children) {
      link(1, 'CHIL', persons.get(personId)!)
      if (relation === 'biological') continue
      const word = relation[0]!.toUpperCase() + relation.slice(1)
      put(2, '_FREL', word)
      put(2, '_MREL', word)
    }
    const citations = union.partnerIds
      .flatMap((id) => tree.persons[id]?.citations ?? [])
      .filter((c) => c.eventId === union.id)
      .filter((c, i, all) => all.findIndex((o) => o.sourceId === c.sourceId && o.detail === c.detail) === i)
    const { status, marriageDate, marriagePlace, endDate } = union
    const together = marriageDate || marriagePlace
    if (status === 'partners') {
      put(1, 'EVEN')
      put(2, 'TYPE', PARTNERS)
    } else if (status === 'married' || together) {
      put(1, 'MARR', together ? undefined : 'Y')
    }
    if (status === 'partners' || together) {
      putDate(2, marriageDate)
      putIf(2, 'PLAC', marriagePlace)
    }
    if (status === 'divorced') put(1, 'DIV', endDate ? undefined : 'Y')
    if (status === 'separated') {
      put(1, 'EVEN')
      put(2, 'TYPE', SEPARATION)
    }
    if (status === 'divorced' || status === 'separated') putDate(2, endDate)
    for (const c of citations) putCitation(1, c)
    putIf(1, 'NOTE', union.notes)
  }

  const putMedia = (item: Media) => {
    out.push(`0 @${objects.get(item.id)}@ OBJE`)
    const path = mediaPaths.get(item.id)!
    put(1, 'FILE', path)
    put(2, 'FORM', path.split('.').at(-1)!)
    putIf(2, 'TITL', item.title)
    putIf(1, '_NAME', item.originalName)
    putDate(1, item.date)
    putIf(1, 'NOTE', item.notes)
  }

  const { name, homePersonId } = tree.info.tree
  put(0, 'HEAD')
  put(1, 'SOUR', 'MYCRANN')
  put(2, 'VERS', version)
  put(2, 'NAME', 'MyCrann')
  put(2, '_TREE', name)
  put(1, 'DATE', `${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`)
  link(1, 'SUBM', 'U1')
  put(1, 'GEDC')
  put(2, 'VERS', '5.5.1')
  put(2, 'FORM', 'LINEAGE-LINKED')
  put(1, 'CHAR', 'UTF-8')
  if (homePersonId && persons.has(homePersonId)) link(1, '_HOME', persons.get(homePersonId)!)
  out.push('0 @U1@ SUBM')
  put(1, 'NAME', name)
  Object.values(tree.persons).forEach(putPerson)
  Object.values(tree.unions).forEach(putUnion)
  for (const source of Object.values(tree.sources)) {
    out.push(`0 @${sources.get(source.id)}@ SOUR`)
    put(1, 'TITL', source.title)
    putIf(1, 'PUBL', source.url)
    putIf(1, 'NOTE', source.notes)
  }
  media.forEach(putMedia)
  put(0, 'TRLR')
  // The mark at the start tells older Windows programs that accents are UTF-8.
  return `\uFEFF${out.join('\r\n')}\r\n`
}
