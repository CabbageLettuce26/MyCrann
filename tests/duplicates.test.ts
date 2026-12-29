import { describe, expect, it } from 'vitest'
import { findDuplicates } from '../src/core/duplicates/find'
import { defaultChoices, mergePersons, type Choices } from '../src/core/duplicates/merge'
import { bareSurname, canonicalFirst, similarity } from '../src/core/duplicates/names'
import { applyEdit, newHistory, undoEdit } from '../src/core/history/history'
import { addChild, addPerson, addUnion, newEvent } from '../src/core/model/edits'
import { emptyTree, type Gender, type Tree } from '../src/core/model/types'

const person = (tree: Tree, id: string, name: string, born = '', gender: Gender = 'unknown') => {
  const [firstName, lastName = ''] = name.split(' ')
  return addPerson(tree, { id, firstName, lastName, gender, events: born ? [newEvent('birth', { id: `${id}-birth`, date: born })] : [] })
}
const pairs = (tree: Tree) => findDuplicates(tree).map((d) => [d.a, d.b].sort().join('+'))

it('knows names that are the same', () => {
  expect(canonicalFirst('Bride')).toBe(canonicalFirst('Brigid'))
  expect(canonicalFirst('Séamus Pat')).toBe(canonicalFirst('Jim'))
  expect(bareSurname("O'Brien")).toBe(bareSurname('Brien'))
  expect(bareSurname('McCarthy')).toBe(bareSurname('Mac Carthy'))
  expect(similarity('murphey', 'murphy')).toBeGreaterThan(0.9)
  expect(similarity('kelly', 'walsh')).toBeLessThan(0.6)
})

describe('finding duplicates', () => {
  it('finds a wife entered twice, and an undated copy of a child', () => {
    const tree = emptyTree()
    person(tree, 'man', 'Michael Roe', '', 'male')
    person(tree, 'w1', 'Brigid Smith')
    person(tree, 'w2', 'Bride Smyth')
    person(tree, 'jim', 'Jim Roe')
    person(tree, 'james', 'James Roe', '1890')
    addChild(tree, addUnion(tree, ['man', 'w1']), 'jim')
    addChild(tree, addUnion(tree, ['man', 'w2']), 'james')
    expect(pairs(tree)).toEqual(expect.arrayContaining(['w1+w2', 'james+jim']))
  })

  it('does not match people who only share a name', () => {
    const tree = emptyTree()
    person(tree, 'a', 'Mary Kelly')
    person(tree, 'b', 'Mary Kelly', '1880')
    person(tree, 'c', 'Mary Kelly', '1850')
    expect(pairs(tree)).toEqual([])
  })

  it('leaves alone father and son, couples, and a name reused in one family', () => {
    const tree = emptyTree()
    person(tree, 'father', 'John Roe', 'ABT 1860', 'male')
    person(tree, 'first', 'John Roe', '1885', 'male')
    person(tree, 'second', 'John Roe', '1887', 'male')
    person(tree, 'wife', 'Joan Roe', '1860')
    const u = addUnion(tree, ['father', 'wife'])
    addChild(tree, u, 'first')
    addChild(tree, u, 'second')
    expect(pairs(tree)).toEqual([])
  })

  it('leaves out pairs already marked as different', () => {
    const tree = emptyTree()
    person(tree, 'a', 'Mary Kelly', '1880')
    person(tree, 'b', 'Mary Kelly', '1880')
    expect(pairs(tree)).toEqual(['a+b'])
    expect(findDuplicates(tree, new Set(['a|b']))).toEqual([])
  })

  it('checks 5,000 people quickly', () => {
    const tree = emptyTree()
    const firsts = ['Mary', 'John', 'Pat', 'Bridget', 'Thomas', 'Kate', 'James', 'Ellen', 'Michael', 'Anne']
    const lasts = ['Kelly', 'Murphy', 'Walsh', 'Byrne', 'Ryan', 'Doran', 'Smith', 'Connor']
    for (let i = 0; i < 5000; i++) person(tree, `p${i}`, `${firsts[i % 10]} ${lasts[i % 8]}`, String(1700 + (i % 263)))
    const start = performance.now()
    findDuplicates(tree)
    expect(performance.now() - start).toBeLessThan(3000)
  })
})

describe('merging', () => {
  const merge = (tree: Tree, keep: string, remove: string, choices: Partial<Choices> = {}) =>
    mergePersons(tree, keep, remove, { ...defaultChoices(tree.persons[keep]!, tree.persons[remove]!), ...choices })

  it('keeps chosen details and combines the rest', () => {
    const tree = emptyTree()
    person(tree, 'a', 'Brigid Smith', '1860')
    person(tree, 'b', 'Bride Smith', '3 MAR 1860', 'female')
    Object.assign(tree.persons.a!, { nicknames: ['Biddy'], biography: 'One.', mediaIds: ['m1'], profileMediaId: null })
    Object.assign(tree.persons.b!, { biography: 'Two.', mediaIds: ['m1', 'm2'], profileMediaId: 'm2' })
    tree.persons.a!.events.push(newEvent('occupation', { id: 'job1', label: 'Farmer', date: '1901' }))
    tree.persons.b!.events.push(newEvent('occupation', { id: 'job2', label: 'farmer' }), newEvent('death', { id: 'd', date: '1930' }))
    tree.persons.b!.citations.push(
      { id: 'c1', sourceId: 's', eventId: 'job2', detail: '' },
      { id: 'c2', sourceId: 's', eventId: 'b-birth', detail: '' }
    )
    tree.info.tree.homePersonId = 'b'
    merge(tree, 'a', 'b', { birth: 'remove' })
    const a = tree.persons.a!
    expect(tree.persons.b).toBeUndefined()
    expect(a).toMatchObject({
      firstName: 'Brigid', gender: 'female', nicknames: ['Biddy'], alternateNames: ['Bride Smith'],
      biography: 'One.\n\nTwo.', mediaIds: ['m1', 'm2'], profileMediaId: 'm2'
    })
    expect(a.events.map((e) => e.id)).toEqual(['b-birth', 'd', 'a-birth', 'job1'])
    expect(a.citations.map((c) => c.eventId)).toEqual(['job1', 'b-birth'])
    expect(tree.info.tree.homePersonId).toBe('a')
  })

  it('joins the two marriages when a wife was entered twice', () => {
    const tree = emptyTree()
    for (const id of ['man', 'w1', 'w2', 'k1', 'k2']) person(tree, id, `${id} Roe`)
    const u1 = addUnion(tree, ['man', 'w1'], { marriageDate: '1850' })
    const u2 = addUnion(tree, ['man', 'w2'], { status: 'married', marriageDate: 'MAY 1850', marriagePlace: 'Testtown' })
    addChild(tree, u1, 'k1')
    addChild(tree, u2, 'k2')
    tree.persons.man!.citations.push({ id: 'c', sourceId: 's', eventId: u2, detail: '' })
    merge(tree, 'w1', 'w2')
    expect(Object.keys(tree.unions)).toEqual([u1])
    expect(tree.unions[u1]).toMatchObject({
      status: 'married', marriageDate: '1850', marriagePlace: 'Testtown', notes: 'Marriage date in the merged record: MAY 1850',
      children: [{ personId: 'k1' }, { personId: 'k2' }]
    })
    expect(tree.persons.man!.citations[0]!.eventId).toBe(u1)
  })

  it('joins copies of a child, whichever parents each was under', () => {
    const tree = emptyTree()
    for (const id of ['dad', 'mum', 'jim', 'james', 'sis']) person(tree, id, `${id} Roe`)
    const full = addUnion(tree, ['dad', 'mum'])
    const part = addUnion(tree, ['dad'])
    addChild(tree, full, 'james')
    addChild(tree, part, 'jim')
    addChild(tree, part, 'sis')
    merge(tree, 'james', 'jim')
    expect(tree.unions[full]!.children.map((c) => c.personId)).toEqual(['james'])
    // The sister's mother is still not known, so nothing is assumed about her.
    expect(tree.unions[part]!.children.map((c) => c.personId)).toEqual(['sis'])
  })

  it('refuses couples and ancestors, and changes nothing', () => {
    const tree = emptyTree()
    for (const id of ['gran', 'dad', 'kid', 'wife']) person(tree, id, `${id} Roe`)
    addChild(tree, addUnion(tree, ['gran']), 'dad')
    addChild(tree, addUnion(tree, ['dad', 'wife']), 'kid')
    const history = newHistory(tree)
    const attempt = (a: string, b: string) => () => applyEdit(history, 'Merge', (t) => merge(t, a, b))
    expect(attempt('dad', 'wife')).toThrow('couple')
    expect(attempt('gran', 'kid')).toThrow('ancestor')
    expect(attempt('dad', 'gran')).toThrow('ancestor')
    expect(Object.keys(history.tree.persons)).toHaveLength(4)
  })

  it('leaves no broken links and undoes completely', () => {
    const tree = emptyTree()
    for (const id of ['dad', 'mum', 'a', 'b', 'w', 'k']) person(tree, id, `${id} Roe`)
    addChild(tree, addUnion(tree, ['dad', 'mum']), 'a')
    addChild(tree, addUnion(tree, ['dad']), 'b')
    addChild(tree, addUnion(tree, ['b', 'w']), 'k')
    const before = newHistory(tree)
    const after = applyEdit(before, 'Merge', (t) => merge(t, 'a', 'b'))
    const linked = Object.values(after.tree.unions).flatMap((u) => [...u.partnerIds, ...u.children.map((c) => c.personId)])
    expect(linked.every((id) => after.tree.persons[id])).toBe(true)
    expect(Object.values(after.tree.unions)).toHaveLength(2)
    expect(undoEdit(after).tree).toBe(before.tree)
  })
})
