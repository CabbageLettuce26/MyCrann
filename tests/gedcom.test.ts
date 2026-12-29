import { describe, expect, it } from 'vitest'
import { readGedcom } from '../src/core/gedcom/read'
import { line } from '../src/core/gedcom/lines'
import { writeGedcom } from '../src/core/gedcom/write'
import { readTree } from '../src/core/model/check'
import { addPerson, fullName, newEvent } from '../src/core/model/edits'
import { emptyTree, type Person, type Tree, type Union } from '../src/core/model/types'
import { hideLiving } from '../src/core/privacy'

const read = (text: string) => readGedcom(new TextEncoder().encode(`0 HEAD\n${text.trim()}\n0 TRLR`))
const write = (tree: Tree, paths: [string, string][] = []) =>
  writeGedcom(tree, { version: '1', now: new Date(2026, 0, 2), mediaPaths: new Map(paths) })
const named = (tree: Tree, name: string) => Object.values(tree.persons).find((p) => fullName(p) === name)!

describe('reading files from other programs', () => {
  const { tree, files, notes } = read(`
0 @I1@ INDI
1 NAME Mary Ann "Molly" /O'Brien/ Snr
2 GIVN Mary Ann "Molly"
2 SURN O'Brien
2 SOUR @S1@
3 PAGE p. 4
1 NAME Mary /Kelly/
2 TYPE married
1 SEX F
1 BIRT
2 DATE @#DGREGORIAN@ 3 Mar 1861
2 PLAC Testtown
2 SOUR @S1@
3 DATA
4 TEXT Line one
5 CONT line two
1 DEAT Y
1 OCCU Dressmaker
2 DATE FROM 1880 TO 1890
1 CENS
2 DATE 1901
2 ADDR House 4
3 CONT Main Street
1 RELI Catholic
1 EVEN
2 TYPE Eviction
2 DATE INT 1887 (the bad winter)
1 NOTE @N1@
1 _FSFTID TEST-123
1 _COLOR 4
1 OBJE
2 FILE C:\\Photos\\mary.jpg
2 TITL Mary
1 FAMS @F1@
0 @I2@ INDI
1 NAME Tom /Kelly/
1 SEX M
1 DEAT
2 DATE (after the war)
1 FAMS @F1@
0 @I3@ INDI
1 NAME Kid /Kelly/
1 FAMC @F1@
2 PEDI adopted
0 @I4@ INDI
1 NAME Stepkid /Kelly/
0 @F1@ FAM
1 HUSB @I2@
1 WIFE @I1@
1 CHIL @I3@
1 CHIL @I4@
2 _FREL Natural
2 _MREL Step
1 CHIL @I99@
1 MARR
2 DATE ABT 1885
2 PLAC Chapel
2 SOUR Marriage register
1 DIV Y
1 ENGA
2 DATE 1884
0 @N1@ NOTE First line
1 CONT Second li
1 CONC ne, me@@example
0 @S1@ SOUR
1 TITL Parish register
1 AUTH A Priest
1 PUBL https://example.com/reg
`)
  const mary = named(tree, "Mary Ann O'Brien Snr")

  it('reads names, events, notes and photos', () => {
    expect(mary).toMatchObject({
      firstName: 'Mary', middleName: 'Ann', suffix: 'Snr', nicknames: ['Molly'], alternateNames: ['Mary Kelly'], gender: 'female',
      biography: 'First line\nSecond line, me@example'
    })
    expect(mary.events.map((e) => [e.type, e.label, e.date, e.place, e.notes])).toEqual([
      ['birth', '', '3 MAR 1861', 'Testtown', ''],
      ['death', '', '', '', ''],
      ['occupation', 'Dressmaker', 'FROM 1880 TO 1890', '', ''],
      ['custom', 'Census', '1901', 'House 4, Main Street', ''],
      ['custom', 'Religion', '', '', 'Catholic'],
      ['custom', 'Eviction', '1887', '', 'Date as written: the bad winter']
    ])
    expect(files).toEqual([{ path: 'C:\\Photos\\mary.jpg', mediaId: mary.profileMediaId }])
    expect(named(tree, 'Tom Kelly').events[0]!.date).toBe('after the war')
  })

  it('reads sources', () => {
    const cited = mary.citations.map((c) => {
      const about = mary.events.find((e) => e.id === c.eventId)?.type ?? (c.eventId ? 'marriage' : 'person')
      return `${tree.sources[c.sourceId]!.title}|${about}|${c.detail}`
    })
    expect(cited.sort()).toEqual([
      'FamilySearch Family Tree|person|TEST-123', 'Marriage register|marriage|', 'Parish register|birth|Line one line two', 'Parish register|person|p. 4'
    ])
    expect(Object.values(tree.sources).find((s) => s.title === 'Parish register')).toMatchObject({ url: 'https://example.com/reg', notes: 'Author: A Priest' })
  })

  it('reads families', () => {
    const couple = Object.values(tree.unions).find((u) => u.partnerIds.length === 2)!
    expect(couple).toMatchObject({ status: 'divorced', marriageDate: 'ABT 1885', marriagePlace: 'Chapel', notes: 'Engagement, 1884' })
    expect(couple.children.map((c) => c.relation)).toEqual(['adopted', 'step'])
    // Tom is the real father, so that is recorded as well.
    const alone = Object.values(tree.unions).find((u) => u.partnerIds.length === 1)!
    expect(alone.children).toEqual([{ personId: named(tree, 'Stepkid Kelly').id, relation: 'biological' }])
  })

  it('says what was left out', () => {
    expect(notes).toEqual([expect.stringContaining('1 family link was left out'), expect.stringContaining('_COLOR (1)')])
  })
})

it('repairs files where someone is their own ancestor or only one side has the link', () => {
  const { tree } = read(`
0 @I1@ INDI
1 NAME A
1 FAMS @F1@
1 FAMC @F2@
0 @I2@ INDI
1 NAME B
1 FAMC @F1@
1 FAMS @F2@
0 @F1@ FAM
0 @F2@ FAM`)
  expect(Object.values(tree.unions)).toHaveLength(1)
  expect(Object.values(tree.unions)[0]!.children).toHaveLength(1)
})

it.each([
  ['UTF-8', (t: string) => Buffer.from(t, 'utf8')],
  ['UTF-16', (t: string) => Buffer.from(`\uFEFF${t}`, 'utf16le')],
  ['Windows', (t: string) => Buffer.from(t, 'latin1')],
  ['ANSEL', (t: string) => Buffer.from(t.replace('í', '\xe2i').replace('CHAR X', 'CHAR ANSEL'), 'latin1')]
])('reads accents in %s files', (_, encode) => {
  const { tree } = readGedcom(encode('0 HEAD\r1 CHAR X\r0 @I1@ INDI\r1 NAME Bríd /Roe/\r0 TRLR'))
  expect(Object.values(tree.persons)[0]!.firstName).toBe('Bríd')
})

it.each(['', 'hello', '{"a":1}', '%PDF-1.4\n1 0 obj'])('refuses a file that is not GEDCOM: %j', (text) => {
  expect(() => readGedcom(new TextEncoder().encode(text))).toThrow('not a GEDCOM')
})

it('keeps lines short without losing a character', () => {
  const text = `${'word '.repeat(300)}\n\n  indented é😀${'x'.repeat(900)} a@b ${'@'.repeat(500)}`
  const lines = line(1, 'NOTE', text)
  expect(Math.max(...lines.map((l) => l.length))).toBeLessThan(256)
  const { tree } = read(`0 @I1@ INDI\n${lines.join('\n')}`)
  expect(Object.values(tree.persons)[0]!.biography).toBe(text)
})

/** The same tree with ids replaced by names, so that two copies can be compared. */
function plain(tree: Tree) {
  const name = (id: string | null) => (id && tree.persons[id] ? fullName(tree.persons[id]) : null)
  const couple = (u: Union) => u.partnerIds.map(name).sort().join('+')
  const about = (p: Person, id: string | null) => {
    const event = p.events.find((e) => e.id === id)
    return event ? `${event.type} ${event.label}` : id ? couple(tree.unions[id]!) : null
  }
  return {
    info: { ...tree.info.tree, homePersonId: name(tree.info.tree.homePersonId) },
    persons: Object.values(tree.persons).map((p) => ({
      ...p, id: 0,
      events: p.events.map((e) => ({ ...e, id: 0 })),
      citations: p.citations.map((c) => `${tree.sources[c.sourceId]!.title}|${about(p, c.eventId)}|${c.detail}`).sort(),
      mediaIds: p.mediaIds.map((m) => tree.media[m]!.title),
      profileMediaId: p.profileMediaId && tree.media[p.profileMediaId]!.title
    })),
    unions: Object.values(tree.unions).map((u) => ({
      ...u, id: 0, partnerIds: couple(u), children: u.children.map((c) => `${name(c.personId)} ${c.relation}`)
    })),
    sources: Object.values(tree.sources).map((s) => ({ ...s, id: 0 })),
    media: Object.values(tree.media).map((m) => [m.title, m.date, m.notes, m.originalName])
  }
}

function fullTree(): Tree {
  const tree = emptyTree()
  tree.info.tree = { id: 'tree', name: 'Test @ tree', homePersonId: 'kid' }
  tree.sources.s1 = { id: 's1', title: 'Census', url: 'https://example.com/a@b', notes: 'Two\nlines' }
  tree.sources.s2 = { id: 's2', title: 'Register', url: '', notes: '' }
  tree.media.m1 = { id: 'm1', fileName: 'x.jpg', originalName: 'old name.jpg', mimeType: 'image/jpeg', title: 'Portrait', date: 'ABT 1900', notes: 'Back row' }
  tree.media.m2 = { id: 'm2', fileName: 'y.pdf', originalName: 'cert.pdf', mimeType: 'application/pdf', title: 'Cert', date: '', notes: '' }
  addPerson(tree, {
    id: 'dad', firstName: 'Mary Pat', middleName: 'De Lourdes', lastName: 'Mac An/Bhaird', suffix: 'Jr', nicknames: ['Pat', 'Big P'],
    alternateNames: ['Paddy Ward'], gender: 'male', living: 'deceased', biography: 'One.\n\nTwo — with "quotes" & @ signs.',
    mediaIds: ['m1', 'm2'], profileMediaId: 'm1',
    events: [
      newEvent('birth', { id: 'b', date: 'BET 1860 AND 1862', place: 'Testtown, Co Test', notes: 'Note' }),
      newEvent('christening', { id: 'c' }), newEvent('occupation', { id: 'o', label: 'Shoemaker', date: '1901' }),
      newEvent('residence', { id: 'r', label: 'Rented', date: 'FROM 1901 TO 1911', place: 'High St' }), newEvent('education', { id: 'e', label: 'School' }),
      newEvent('immigration', { id: 'i', date: 'AFT 1880' }), newEvent('military', { id: 'm', label: 'Private', date: '1915' }),
      newEvent('custom', { id: 'x', label: 'Eviction', date: 'the bad winter' }), newEvent('burial', { id: 'u', place: 'Graveyard' })
    ],
    citations: [
      { id: 'c1', sourceId: 's1', eventId: 'o', detail: 'House 4' }, { id: 'c2', sourceId: 's2', eventId: 'u1', detail: 'p. 9' },
      { id: 'c3', sourceId: 's2', eventId: null, detail: '' }
    ]
  })
  addPerson(tree, { id: 'mum', firstName: 'Ann', lastName: 'Roe', gender: 'female', events: [newEvent('death', { id: 'd', date: '12 MAY 1940' })], citations: [{ id: 'c4', sourceId: 's2', eventId: 'u1', detail: 'p. 9' }] })
  addPerson(tree, { id: 'kid', firstName: 'Kid', gender: 'other', living: 'living' })
  addPerson(tree, { id: 'step', middleName: 'Only', lastName: 'Step' })
  addPerson(tree, { id: 'none' })
  const union = (id: string, partnerIds: string[], fields: Partial<Union>) => {
    tree.unions[id] = { id, partnerIds, status: 'unknown', marriageDate: '', marriagePlace: '', endDate: '', notes: '', children: [], ...fields }
  }
  union('u1', ['mum', 'dad'], {
    status: 'divorced', marriageDate: '1885', marriagePlace: 'Chapel', endDate: '1890', notes: 'A\nB',
    children: [{ personId: 'kid', relation: 'adopted' }, { personId: 'step', relation: 'step' }]
  })
  union('u2', ['dad', 'none'], { status: 'partners', marriageDate: '1891' })
  union('u3', ['kid', 'none'], { status: 'separated', endDate: '1950' })
  union('u4', ['kid', 'step'], { status: 'married' })
  union('u5', ['mum'], { children: [{ personId: 'none', relation: 'unknown' }] })
  union('u6', [], { children: [{ personId: 'mum', relation: 'biological' }, { personId: 'none', relation: 'foster' }] })
  return tree
}

it('writes a file that reads back as exactly the same tree', () => {
  const tree = fullTree()
  const text = write(tree, [['m1', 'media/a.jpg'], ['m2', 'media/b.pdf']])
  const back = readGedcom(new TextEncoder().encode(text))
  expect(back.notes).toEqual([])
  expect(plain(back.tree)).toEqual(plain(tree))
  expect(back.files.map((f) => f.path)).toEqual(['media/a.jpg', 'media/b.pdf'])
  expect(text).toContain('1 NAME Mary Pat De Lourdes /Mac An-Bhaird/ Jr\r\n')
  expect(text).toContain('2 DATE (the bad winter)')
  // Every link leads to a record.
  const records = new Set([...text.matchAll(/^0 @(\w+)@/gm)].map((m) => m[1]))
  for (const [, xref] of text.matchAll(/^[1-9] \w+ @(\w+)@/gm)) expect(records).toContain(xref)
})

it('hides living people completely, except for their names and family', () => {
  const tree = fullTree()
  Object.assign(tree.persons.kid!, { biography: 'SECRET', nicknames: ['SECRET'], mediaIds: ['m1'], events: [newEvent('birth', { date: '1999', place: 'SECRET' })] })
  tree.persons.dad!.citations.push({ id: 'c9', sourceId: 's1', eventId: 'u4', detail: '' })
  tree.unions.u4!.marriagePlace = 'SECRET'
  tree.media.m1!.title = 'SECRET photo'
  const hidden = hideLiving(tree, 2026)
  expect(JSON.stringify(hidden)).not.toContain('SECRET')
  expect(hidden.persons.kid!.firstName).toBe('Kid')
  expect(hidden.persons.dad!.events).toHaveLength(9)
  expect(Object.keys(hidden.media)).toEqual(['m2'])
  expect(tree.persons.kid!.biography).toBe('SECRET')
})

it('makes a damaged or hand-edited tree safe', () => {
  const tree = JSON.parse(JSON.stringify(fullTree()))
  expect(readTree(tree)).toEqual(fullTree())
  tree.persons.dad.events = [null, { id: 'q', type: 'party' }]
  tree.persons.dad.nicknames = 'x'
  tree.persons.bad = 7
  tree.unions.u5.children.push({ personId: 'ghost' }, { personId: 'mum' })
  tree.info.tree.homePersonId = 'ghost'
  const safe = readTree(tree)
  expect(safe.persons.dad).toMatchObject({ nicknames: [], events: [{ type: 'custom', label: '' }] })
  expect(safe.unions.u5!.children).toHaveLength(1)
  expect(safe.persons.bad).toBeUndefined()
  expect(safe.info.tree.homePersonId).toBeNull()
  for (const bad of [null, [], {}, { persons: [] }]) expect(() => readTree(bad)).toThrow('no family tree')
})

it('reads and writes 5,000 people quickly', () => {
  const tree = emptyTree()
  for (let i = 0; i < 5000; i++) addPerson(tree, { id: `p${i}`, firstName: `N${i}`, lastName: 'Big', events: [newEvent('birth', { date: '1800' })] })
  for (let i = 1; i < 5000; i++) {
    const id = `u${i >> 1}`
    tree.unions[id] ??= { id, partnerIds: [`p${i >> 1}`], status: 'unknown', marriageDate: '', marriagePlace: '', endDate: '', notes: '', children: [] }
    tree.unions[id].children.push({ personId: `p${i}`, relation: 'biological' })
  }
  const start = performance.now()
  const back = readGedcom(new TextEncoder().encode(write(tree)))
  expect(performance.now() - start).toBeLessThan(3000)
  expect(Object.keys(back.tree.persons)).toHaveLength(5000)
  expect(Object.keys(back.tree.unions)).toHaveLength(Object.keys(tree.unions).length)
})
