import { beforeEach, describe, expect, it } from 'vitest'
import {
  addChild, addParent, addPerson, addSibling, addSpouse, addUnion, attachMedia, deleteCitation, deleteEvent,
  detachMedia, newEvent, removeFromUnion, saveCitation
} from '../src/core/model/edits'
import { childrenOf, lifespan, parentUnions, partnerUnions } from '../src/core/model/family'
import { emptyTree, type Media, type Tree } from '../src/core/model/types'
import { searchPeople } from '../src/core/search'

let tree: Tree
beforeEach(() => {
  tree = emptyTree()
  for (const id of ['dad', 'mum', 'a', 'b', 'c']) addPerson(tree, { id, firstName: id })
})
// A fresh copy each time, as saved trees are never changed in place and the index relies on it.
const parentsOf = (id: string) =>
  parentUnions({ ...tree, unions: { ...tree.unions } }, id).map((u) => [...u.partnerIds].sort())

describe('adding parents', () => {
  it('joins the first parent', () => {
    addParent(tree, 'a', 'dad')
    addParent(tree, 'a', 'mum', { unionId: parentUnions(tree, 'a')[0]!.id })
    expect(parentsOf('a')).toEqual([['dad', 'mum']])
    expect(Object.keys(tree.unions)).toHaveLength(1)
  })

  it('does not assume brothers and sisters share the new parent', () => {
    const u = addUnion(tree, ['dad'])
    for (const id of ['a', 'b', 'c']) addChild(tree, u, id, id === 'a' ? 'adopted' : 'biological')
    addParent(tree, 'a', 'mum', { unionId: u })
    expect(parentsOf('a')).toEqual([['dad', 'mum']])
    expect(parentsOf('b')).toEqual([['dad']])
    // Doing the same for the next child uses the same couple.
    addParent(tree, 'b', 'mum', { unionId: u })
    expect(Object.keys(tree.unions)).toHaveLength(2)
    const couple = Object.values(tree.unions).find((x) => x.partnerIds.length === 2)!
    expect(couple.children).toEqual([
      { personId: 'a', relation: 'adopted' },
      { personId: 'b', relation: 'biological' }
    ])
  })

  it('can apply to the whole family', () => {
    const u = addUnion(tree, ['dad'])
    for (const id of ['a', 'b']) addChild(tree, u, id)
    addParent(tree, 'a', 'mum', { unionId: u, wholeFamily: true })
    expect(parentsOf('b')).toEqual([['dad', 'mum']])
    expect(Object.keys(tree.unions)).toEqual([u])
  })

  it('uses the couple already recorded, and drops the emptied family', () => {
    const couple = addSpouse(tree, 'dad', 'mum', { status: 'divorced' })
    const alone = addUnion(tree, ['dad'])
    addChild(tree, alone, 'a')
    addParent(tree, 'a', 'mum', { unionId: alone })
    expect(Object.keys(tree.unions)).toEqual([couple])
    expect(() => addSpouse(tree, 'mum', 'dad')).toThrow('already')
  })

  it('keeps siblings together when their parents are found later', () => {
    addSibling(tree, 'a', 'b')
    const u = parentUnions(tree, 'a')[0]!.id
    addParent(tree, 'a', 'dad', { unionId: u })
    expect(parentsOf('b')).toEqual([['dad']])
    expect(() => addSibling(tree, 'c', 'c')).toThrow()
  })
})

it('unlinks one person without breaking the family', () => {
  const u = addSpouse(tree, 'dad', 'mum')
  addChild(tree, u, 'a')
  removeFromUnion(tree, u, 'mum')
  expect(tree.unions[u]).toMatchObject({ partnerIds: ['dad'], children: [{ personId: 'a' }] })
  removeFromUnion(tree, u, 'a')
  expect(tree.unions[u]).toBeUndefined()
})

it('orders partners and children by date', () => {
  const later = addSpouse(tree, 'dad', 'mum', { marriageDate: '1900' })
  const first = addSpouse(tree, 'dad', 'a', { marriageDate: 'BEF 1890' })
  addPerson(tree, { id: 'young', events: [newEvent('birth', { date: '1905' })] })
  addPerson(tree, { id: 'old', events: [newEvent('christening', { date: '1901' })] })
  for (const id of ['b', 'young', 'old']) addChild(tree, later, id)
  expect(partnerUnions(tree, 'dad').map((u) => u.id)).toEqual([first, later])
  expect(childrenOf(tree, tree.unions[later]!).map((p) => p.id)).toEqual(['old', 'young', 'b'])
})

it('describes dates in short', () => {
  const span = (...events: Parameters<typeof newEvent>[]) => {
    addPerson(tree, { id: 'x', events: events.map((e) => newEvent(...e)) })
    return lifespan(tree.persons.x!)
  }
  expect(span()).toBe('Dates unknown')
  expect(span(['birth', { date: '1990' }])).toBe('Born 1990')
  expect(span(['birth', { date: 'ABT 1861' }], ['death', { date: '1936' }])).toBe('1861–1936')
  expect(span(['death', {}])).toBe('Dates unknown')
})

it('keeps shared sources and photos until nobody uses them', () => {
  const source = { id: 's', title: '1911 census', url: '', notes: '' }
  const birth = newEvent('birth', { id: 'e', date: '1890' })
  tree.persons.a!.events.push(birth)
  saveCitation(tree, 'a', { id: 'c1', sourceId: '', eventId: 'e', detail: '' }, source)
  saveCitation(tree, 'b', { id: 'c2', sourceId: 's', eventId: null, detail: '' }, source)
  deleteEvent(tree, 'a', 'e')
  expect(tree.persons.a!.citations[0]!.eventId).toBeNull()
  deleteCitation(tree, 'a', 'c1')
  expect(tree.sources.s).toBeDefined()
  deleteCitation(tree, 'b', 'c2')
  expect(tree.sources.s).toBeUndefined()

  const file = (id: string, mimeType: string): Media => ({ id, mimeType, fileName: '', originalName: '', title: '', date: '', notes: '' })
  attachMedia(tree, 'a', [file('pdf', 'application/pdf'), file('jpg', 'image/jpeg')])
  expect(tree.persons.a!.profileMediaId).toBe('jpg')
  detachMedia(tree, 'a', 'jpg')
  expect(tree.persons.a!.profileMediaId).toBeNull()
  expect(tree.media.jpg).toBeUndefined()
})

describe('search', () => {
  beforeEach(() => {
    addPerson(tree, { id: 'thomas', firstName: 'Thomas', lastName: 'Murphy', events: [newEvent('birth', { date: '1890' })] })
    addPerson(tree, { id: 'elder', firstName: 'Thomas', lastName: 'Murphy', events: [newEvent('birth', { date: '1840' })] })
    addPerson(tree, { id: 'sean', firstName: 'Seán', lastName: "O'Briain", nicknames: ['Jackie'], alternateNames: ['John O Brien'] })
  })
  const ids = (query: string) => searchPeople(tree, query).map((p) => p.id)
  it.each([
    ['tho mur', ['elder', 'thomas']],
    ['MURPHY 1890', ['thomas']],
    ['murphy, thomas', ['elder', 'thomas']],
    ['sean obriain', ['sean']],
    ['jackie', ['sean']],
    ['obrien', ['sean']],
    ['homas', []]
  ])('finds "%s"', (query, expected) => expect(ids(query)).toEqual(expected))

  it('stays quick with 20,000 people', () => {
    for (let i = 0; i < 20_000; i++) addPerson(tree, { firstName: `Mary${i}`, lastName: 'Kelly' })
    searchPeople(tree, 'kelly')
    const start = performance.now()
    expect(searchPeople(tree, 'mary19999')).toHaveLength(1)
    expect(performance.now() - start).toBeLessThan(200)
  })
})
