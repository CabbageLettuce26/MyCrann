import { normaliseDate, parseDate } from '../dates/dates'
import { repairLinks } from '../model/check'
import { addPerson, newEvent, newId } from '../model/edits'
import { emptyTree, type ChildRelation, type EventType, type Id, type LifeEvent, type Person, type Tree, type Union } from '../model/types'
import { child, childrenWith, decode, parseLines, valueOf, type Node } from './lines'
import { EVENT_TAGS, FAMILY_TAGS, IGNORED, MILITARY, NAMED_TAGS, PARTNERS, SEPARATION } from './tags'

export interface GedcomFile {
  tree: Tree
  /** Pictures and documents the file mentions. Their records in the tree have no file yet. */
  files: { mediaId: Id; path: string }[]
  /** Things the user should know about how it was read. */
  notes: string[]
}

const FAMILYSEARCH = 'FamilySearch Family Tree'

export function readGedcom(bytes: Uint8Array): GedcomFile {
  return new Reader(parseLines(decode(bytes))).read()
}

class Reader {
  private readonly tree = emptyTree()
  private readonly files = new Map<string, Id>()
  private readonly personIds = new Map<string, Id>()
  private readonly sourceIds = new Map<string, Id>()
  private readonly linked: Map<string, Node>
  private readonly skipped = new Map<string, number>()
  private readonly ours: boolean

  constructor(private readonly records: Node[]) {
    this.linked = new Map(records.filter((r) => r.xref).map((r) => [`${r.tag} ${r.xref}`, r]))
    this.ours = valueOf(records[0], 'SOUR') === 'MYCRANN'
  }

  read(): GedcomFile {
    const people = this.records.filter((r) => r.tag === 'INDI')
    const families = this.records.filter((r) => r.tag === 'FAM')
    for (const record of people) this.personIds.set(record.xref, newId())
    for (const record of this.records) if (record.tag === 'SOUR' && record.xref) this.readSource(record)
    for (const record of people) this.readPerson(record)
    const missing = this.readFamilies(families, people)

    const { info, persons } = this.tree
    const [head] = this.records
    info.tree.name = valueOf(child(head, 'SOUR'), '_TREE') || info.tree.name
    // Most programs write the main person first.
    const home = child(head, '_HOME', '_ROOT')?.link
    info.tree.homePersonId = (home && this.personIds.get(home)) || (this.ours ? null : (Object.keys(persons)[0] ?? null))

    const notes: string[] = []
    const removed = repairLinks(this.tree) + missing
    if (removed > 0) notes.push(`${removed} family ${removed === 1 ? 'link was' : 'links were'} left out, because the person was missing, repeated or their own ancestor.`)
    if (this.skipped.size > 0) {
      const list = [...this.skipped].sort((a, b) => b[1] - a[1]).map(([tag, count]) => `${tag} (${count})`)
      notes.push(`Not brought in, as MyCrann has no place for it: ${list.slice(0, 12).join(', ')}${list.length > 12 ? ' and others' : ''}.`)
    }
    return { tree: this.tree, files: [...this.files].map(([path, mediaId]) => ({ path, mediaId })), notes }
  }

  private skip(tag: string): void {
    this.skipped.set(tag, (this.skipped.get(tag) ?? 0) + 1)
  }

  private readPerson(record: Node): void {
    const [name, ...otherNames] = childrenWith(record, 'NAME')
    const id = this.personIds.get(record.xref)!
    addPerson(this.tree, {
      id,
      ...readName(name),
      gender: ({ M: 'male', F: 'female', X: 'other' } as const)[valueOf(record, 'SEX').toUpperCase()] ?? 'unknown'
    })
    const person = this.tree.persons[id]!
    person.alternateNames.push(...otherNames.map(plainName), ...childrenWith(record, 'ALIA').map((n) => n.value.replaceAll('/', '').trim()))
    if (name) this.readCitations(name, [person], null)

    const biography: string[] = this.readNotes(record)
    for (const node of record.children) {
      const type = EVENT_TAGS[node.tag]
      if (type || Object.hasOwn(NAMED_TAGS, node.tag)) {
        const event = this.readEvent(node, type ?? 'custom')
        person.events.push(event)
        this.readCitations(node, [person], event.id)
        this.readMedia(node, [person])
      } else if (node.tag === '_FSFTID' || node.tag === '_FID') {
        this.cite(person, this.namedSource(FAMILYSEARCH, 'https://www.familysearch.org/tree'), null, node.value.trim())
      } else if (node.tag === '_LIVING') {
        person.living = /^n/i.test(node.value) ? 'deceased' : 'living'
      } else if (!['NAME', 'SEX', 'ALIA', 'NOTE', 'SNOTE', 'SOUR', 'OBJE'].includes(node.tag) && !IGNORED.has(node.tag)) {
        this.skip(node.tag)
      }
    }
    // Written beside "deceased" for the sake of other programs, so it says nothing new.
    if (this.ours && person.living === 'deceased') {
      person.events = person.events.filter((e) => e.type !== 'death' || e.date || e.place || e.notes || e.label || person.citations.some((c) => c.eventId === e.id))
    }
    person.nicknames = [...new Set(person.nicknames)]
    person.alternateNames = [...new Set(person.alternateNames.filter(Boolean))]
    person.biography = biography.join('\n\n')
    this.readCitations(record, [person], null)
    this.readMedia(record, [person])
  }

  private readEvent(node: Node, type: EventType): LifeEvent {
    const { date, note } = readDate(valueOf(node, 'DATE'))
    const typeName = valueOf(node, 'TYPE')
    const value = /^y$/i.test(node.value.trim()) ? '' : node.value.trim()
    const address = readAddress(child(node, 'ADDR'))
    const place = valueOf(node, 'PLAC')
    const notes = [note]
    let label = value || typeName
    if (type === 'custom') {
      if (typeName === MILITARY) {
        type = 'military'
        label = value
      } else {
        // "Religion: Catholic" has a name and an answer. A plain event has just a name.
        const known = NAMED_TAGS[node.tag]
        label = known || typeName || value || 'Event'
        if (known && typeName) notes.push(typeName)
        if (value && value !== label) notes.push(value)
      }
    } else if (value && typeName) notes.push(typeName)
    if (node.tag === 'BAPM' && !label) label = 'Baptism'
    if (address && place && address !== place) notes.push(`Address: ${address}`)
    for (const [tag, name] of [['CAUS', 'Cause'], ['AGE', 'Age'], ['AGNC', 'Recorded by'], ['RELI', 'Religion']] as const) {
      const text = valueOf(node, tag)
      if (text) notes.push(`${name}: ${text}`)
    }
    notes.push(...this.readNotes(node))
    return newEvent(type, { label, date, place: place || address, notes: notes.filter(Boolean).join('\n') })
  }

  private readNotes(node: Node): string[] {
    return childrenWith(node, 'NOTE', 'SNOTE')
      .map((note) => {
        const record = note.link ? (this.linked.get(`NOTE ${note.link}`) ?? this.linked.get(`SNOTE ${note.link}`)) : note
        return record?.value.trim() ?? ''
      })
      .filter(Boolean)
  }

  private readSource(record: Node): void {
    const published = valueOf(record, 'PUBL')
    const url = [valueOf(record, '_URL', 'WWW', '_LINK'), published].map(webLink).find(Boolean) ?? ''
    const parts = [
      ['Author', valueOf(record, 'AUTH')],
      ['Published', published === url ? '' : published],
      ['Text', valueOf(record, 'TEXT')]
    ]
    const id = newId()
    this.sourceIds.set(record.xref, id)
    this.tree.sources[id] = {
      id,
      title: (valueOf(record, 'TITL') || valueOf(record, 'ABBR') || 'Untitled source').replace(/\s*\n\s*/g, ' '),
      url,
      notes: [...parts.filter(([, text]) => text).map(([name, text]) => `${name}: ${text}`), ...this.readNotes(record)].join('\n')
    }
    // Pictures of a source have nobody to belong to, so they go in the gallery.
    this.readMedia(record, [])
  }

  /** One shared source for text that the file repeats instead of linking to. */
  private namedSource(title: string, url = ''): Id {
    const key = `named ${title}`
    let id = this.sourceIds.get(key)
    if (!id) {
      id = newId()
      this.sourceIds.set(key, id)
      this.tree.sources[id] = { id, title, url, notes: '' }
    }
    return id
  }

  private readCitations(node: Node, people: Person[], eventId: Id | null): void {
    for (const citation of childrenWith(node, 'SOUR')) {
      const sourceId = citation.link ? this.sourceIds.get(citation.link) : citation.value.trim() && this.namedSource(citation.value.trim())
      if (!sourceId) continue
      const data = child(citation, 'DATA')
      const detail = [
        valueOf(citation, 'PAGE'),
        valueOf(data, 'TEXT') || valueOf(citation, 'TEXT'),
        valueOf(citation, '_LINK', 'WWW', '_URL'),
        ...this.readNotes(citation)
      ]
      for (const person of people) this.cite(person, sourceId, eventId, detail.filter(Boolean).join(' · ').replace(/\s*\n\s*/g, ' '))
      this.readMedia(citation, people)
    }
  }

  private cite(person: Person, sourceId: Id, eventId: Id | null, detail: string): void {
    if (person.citations.some((c) => c.sourceId === sourceId && c.eventId === eventId && c.detail === detail)) return
    person.citations.push({ id: newId(), sourceId, eventId, detail })
  }

  private readMedia(node: Node, people: Person[]): void {
    for (const object of childrenWith(node, 'OBJE')) {
      const record = object.link ? this.linked.get(`OBJE ${object.link}`) : object
      if (!record) continue
      for (const file of childrenWith(record, 'FILE')) {
        const path = file.value.trim()
        if (!path) continue
        let mediaId = this.files.get(path)
        if (!mediaId) {
          mediaId = newId()
          this.files.set(path, mediaId)
          const originalName = path.split(/[\\/]/).at(-1)!
          this.tree.media[mediaId] = {
            id: mediaId,
            fileName: '',
            originalName: valueOf(record, '_NAME') || originalName,
            mimeType: '',
            title: valueOf(file, 'TITL') || valueOf(record, 'TITL') || originalName.replace(/\.\w+$/, ''),
            date: readDate(valueOf(record, '_DATE', 'DATE')).date,
            notes: this.readNotes(record).join('\n\n')
          }
        }
        for (const person of people) {
          if (!person.mediaIds.includes(mediaId)) person.mediaIds.push(mediaId)
          const main = valueOf(object, '_PRIM') || valueOf(record, '_PRIM')
          const isPicture = /\.(jpe?g|png|gif|webp|bmp|avif)$/i.test(path)
          if (/^y/i.test(main) || (!main && !this.ours && isPicture && node.tag === 'INDI')) person.profileMediaId ??= mediaId
        }
      }
    }
  }

  /** Returns how many links pointed at people who are not in the file. */
  private readFamilies(families: Node[], people: Node[]): number {
    let missing = 0
    const find = (nodes: Node[]) =>
      nodes.flatMap((node) => {
        const id = this.personIds.get(node.link)
        if (!id && node.link !== 'VOID') missing++
        return id ? [{ id, node }] : []
      })
    /** What each person's own record says about their families, for files where the two sides disagree. */
    const asPartner = new Map<string, Id[]>()
    const asChild = new Map<string, { id: Id; pedigree: string }[]>()
    for (const record of people) {
      const id = this.personIds.get(record.xref)!
      for (const node of childrenWith(record, 'FAMS')) asPartner.set(node.link, [...(asPartner.get(node.link) ?? []), id])
      for (const node of childrenWith(record, 'FAMC')) {
        asChild.set(node.link, [...(asChild.get(node.link) ?? []), { id, pedigree: valueOf(node, 'PEDI') }])
      }
    }

    const mixed: { childId: Id; union: Union; index: number }[] = []
    for (const record of families) {
      const partners = find(['HUSB', 'WIFE'].flatMap((tag) => childrenWith(record, tag)))
      const partnerIds = [...new Set([...partners.map((p) => p.id), ...(asPartner.get(record.xref) ?? [])])].slice(0, 2)
      const id = newId()
      const union: Union = { id, partnerIds, status: 'unknown', marriageDate: '', marriagePlace: '', endDate: '', notes: '', children: [] }
      this.tree.unions[id] = union

      const listed = find(childrenWith(record, 'CHIL'))
      const claims = asChild.get(record.xref) ?? []
      for (const { id: childId, node } of listed) {
        const pedigree = relationOf(claims.find((c) => c.id === childId)?.pedigree ?? '')
        // A child can be one partner's own and the other's stepchild.
        const sides = partnerIds.map((partnerId) => {
          const tag = partners.find((p) => p.id === partnerId)?.node.tag
          return relationOf(valueOf(node, tag === 'WIFE' ? '_MREL' : '_FREL')) ?? pedigree ?? 'biological'
        })
        const own = sides.indexOf('biological')
        const other = sides.length > 0 ? sides.find((s) => s !== 'biological') : (relationOf(valueOf(node, '_FREL', '_MREL')) ?? pedigree)
        union.children.push({ personId: childId, relation: other ?? 'biological' })
        if (own >= 0 && other) mixed.push({ childId, union, index: own })
      }
      for (const claim of claims) {
        if (!listed.some((c) => c.id === claim.id)) {
          union.children.push({ personId: claim.id, relation: relationOf(claim.pedigree) ?? 'biological' })
        }
      }
      this.readCouple(record, union)
    }

    for (const { childId, union, index } of mixed) {
      const parentId = union.partnerIds[index]!
      const known = Object.values(this.tree.unions).filter((u) => u.partnerIds.includes(parentId))
      if (known.some((u) => u.children.some((c) => c.personId === childId && c.relation === 'biological'))) continue
      const alone = known.find((u) => u.partnerIds.length === 1)
      const link = { personId: childId, relation: 'biological' as const }
      if (alone) alone.children.push(link)
      else {
        const id = newId()
        this.tree.unions[id] = { id, partnerIds: [parentId], status: 'unknown', marriageDate: '', marriagePlace: '', endDate: '', notes: '', children: [link] }
      }
    }
    return missing
  }

  private readCouple(record: Node, union: Union): void {
    const partners = union.partnerIds.map((id) => this.tree.persons[id]!)
    const notes: string[] = []
    const describe = (name: string, { date, place, label, notes: text }: LifeEvent) =>
      notes.push([[name, label !== name && label, date, place].filter(Boolean).join(', '), text].filter(Boolean).join('\n'))
    let married = false
    let ending: Union['status'] | null = null

    for (const node of record.children) {
      const type = valueOf(node, 'TYPE')
      if (node.tag === 'MARR' || (node.tag === 'EVEN' && type === PARTNERS)) {
        const event = this.readEvent(node, 'birth')
        if (!union.marriageDate && !union.marriagePlace) {
          union.marriageDate = event.date
          union.marriagePlace = event.place
          if (event.notes) notes.push(event.notes)
          if (node.tag === 'MARR' && event.label) notes.push(event.label)
        } else describe('Marriage', event)
        if (node.tag === 'MARR') married = true
        else union.status = 'partners'
      } else if (['DIV', '_SEPR'].includes(node.tag) || (node.tag === 'EVEN' && /^separat/i.test(type))) {
        if (node.tag === 'DIV' && /^n/i.test(node.value)) continue
        const status = node.tag === 'DIV' ? 'divorced' : 'separated'
        const event = this.readEvent(node, 'birth')
        if (ending === 'divorced' || (ending && status === 'separated')) describe(status === 'divorced' ? 'Divorce' : SEPARATION, event)
        else {
          if (ending && union.endDate) notes.push(`${SEPARATION}, ${union.endDate}`)
          ending = status
          union.endDate = event.date
          if (event.place) notes.push(`${status === 'divorced' ? 'Divorce' : SEPARATION}: ${event.place}`)
          if (event.notes) notes.push(event.notes)
        }
      } else if (FAMILY_TAGS[node.tag]) {
        describe(type || FAMILY_TAGS[node.tag]!, this.readEvent(node, 'birth'))
      } else {
        if (!['NOTE', 'SNOTE', 'SOUR', 'OBJE'].includes(node.tag) && !IGNORED.has(node.tag)) this.skip(node.tag)
        continue
      }
      this.readCitations(node, partners, union.id)
      this.readMedia(node, partners)
    }
    if (ending) union.status = ending
    else if (married) union.status = 'married'
    union.notes = [...notes, ...this.readNotes(record)].join('\n')
    this.readCitations(record, partners, union.id)
    this.readMedia(record, partners)
  }
}

function readName(node: Node | undefined): Partial<Person> {
  if (!node) return {}
  const [, before = '', surname = '', after = ''] = /^([^/]*)(?:\/([^/]*)\/?(.*))?$/s.exec(node.value) ?? []
  const nicknames = valueOf(node, 'NICK').split(',')
  // Nicknames are often written into the name itself, as in: Bridget "Biddy" /Kelly/
  const given = (valueOf(node, 'GIVN') || before).replace(/["“]([^"”]+)["”]/g, (_, nickname: string) => {
    nicknames.push(nickname)
    return ' '
  })
  const words = tidy(given)
  const split = child(node, '_MIDN')
  const middle = split ? tidy(split.value) : words.split(' ').slice(1).join(' ')
  const lastName = tidy([valueOf(node, 'SPFX'), valueOf(node, 'SURN') || surname].filter(Boolean).join(' '))
  const title = valueOf(node, 'NPFX')
  return {
    firstName: middle && words.endsWith(middle) ? words.slice(0, -middle.length).trim() : words,
    middleName: words.endsWith(middle) ? middle : '',
    lastName,
    suffix: tidy(valueOf(node, 'NSFX') || after),
    nicknames: nicknames.map(tidy).filter(Boolean),
    alternateNames: title ? [tidy(`${title} ${words} ${lastName}`)] : []
  }
}

const tidy = (text: string) => text.trim().replace(/\s+/g, ' ')

function plainName(node: Node): string {
  const parts = [valueOf(node, 'NPFX'), valueOf(node, 'GIVN'), valueOf(node, 'SPFX'), valueOf(node, 'SURN'), valueOf(node, 'NSFX')]
  return tidy(node.value.replaceAll('/', ' ')) || tidy(parts.join(' '))
}

function readDate(text: string): { date: string; note: string } {
  const calendar = /@#D([A-Z ]+)@/i.exec(text)?.[1]?.toUpperCase()
  const plain = tidy(text.replace(/@#D[A-Z ]+@/gi, ' '))
  const note = calendar && calendar !== 'GREGORIAN' ? `Date is in the ${calendar[0]}${calendar.slice(1).toLowerCase()} calendar.` : ''
  // "INT 1899 (about Easter)" is a date with the original words.
  const worked = /^INT (.+?) ?\((.*)\)$/i.exec(plain)
  if (worked) return { date: normaliseDate(worked[1]!), note: [`Date as written: ${worked[2]}`, note].filter(Boolean).join('\n') }
  const phrase = /^\((.*)\)$/.exec(plain)?.[1] ?? plain
  // Months in the French and Hebrew calendars are not ours, so those are kept as text.
  return { date: parseDate(phrase) ? normaliseDate(phrase) : phrase, note }
}

function readAddress(node: Node | undefined): string {
  if (!node) return ''
  const lines = node.value.split('\n')
  if (!node.value.trim()) for (const tag of ['ADR1', 'ADR2', 'ADR3', 'CITY', 'STAE', 'POST', 'CTRY']) lines.push(valueOf(node, tag))
  return lines.map((l) => l.trim()).filter(Boolean).join(', ')
}

function relationOf(text: string): ChildRelation | null {
  const word = text.trim().toLowerCase()
  if (!word) return null
  if (/^(birth|natural|biological)/.test(word)) return 'biological'
  if (word.startsWith('adopt')) return 'adopted'
  if (word.startsWith('step')) return 'step'
  if (word.startsWith('foster')) return 'foster'
  return 'unknown'
}

const webLink = (text: string): string => /^https?:\/\/\S+$/i.exec(text.trim())?.[0] ?? ''
