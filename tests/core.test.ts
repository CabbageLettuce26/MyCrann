import { describe, expect, it } from 'vitest'
import { dateYear, normaliseDate, parseDate } from '../src/core/dates/dates'
import { isLiving } from '../src/core/dates/living'
import { applyEdit, diffTrees, newHistory, redoEdit, undoEdit } from '../src/core/history/history'
import { addChild, addPartner, addPerson, addUnion, deletePerson, newEvent, removeChild, setHomePerson } from '../src/core/model/edits'
import { emptyTree, type EventType, type LivingSetting } from '../src/core/model/types'

describe('dates', () => {
  it.each([
    ['abt 1890', 'ABT 1890'],
    ['c.1890', 'ABT 1890'],
    ['c1890', 'ABT 1890'],
    ['Circa March 1890', 'ABT MAR 1890'],
    ['cal 1890', 'ABT 1890'],
    ['before 1920', 'BEF 1920'],
    ['AFT 1905', 'AFT 1905'],
    ['bet 1880 and 1885', 'BET 1880 AND 1885'],
    ['1861', '1861'],
    ['12th May 1895', '12 MAY 1895'],
    ['12/5/1895', '12 MAY 1895'],
    ['1895-05-12', '12 MAY 1895'],
    ['29 feb 1904', '29 FEB 1904']
  ])('reads %s', (typed, standard) => {
    expect(normaliseDate(typed)).toBe(standard)
    expect(normaliseDate(standard)).toBe(standard)
  })

  it.each(['', 'unknown', '31 FEB 1900', '29 FEB 1900', '10 FOO 1900', '1/13/1900', 'BET 1890 AND 1880', 'ABT'])(
    'rejects %s but keeps the text',
    (typed) => {
      expect(parseDate(typed)).toBeNull()
      expect(normaliseDate(typed)).toBe(typed)
    }
  )

  it('gives a year for sorting', () => {
    expect(dateYear('BET 1880 AND 1886')).toBe(1883)
    expect(dateYear('nonsense')).toBeNull()
  })
})

describe('living rule', () => {
  const living = (setting: LivingSetting, ...events: [EventType, string][]) => {
    const tree = emptyTree()
    const id = addPerson(tree, { living: setting, events: events.map(([type, date]) => newEvent(type, { date })) })
    return isLiving(tree.persons[id]!, 2026)
  }
  it('works it out from dates', () => {
    expect(living('auto')).toBe(true)
    expect(living('auto', ['birth', '1917'])).toBe(true)
    expect(living('auto', ['birth', '1916'])).toBe(false)
    expect(living('auto', ['birth', 'BET 1900 AND 1950'])).toBe(true)
    expect(living('auto', ['christening', 'ABT 1861'])).toBe(false)
    expect(living('auto', ['birth', '1990'], ['death', ''])).toBe(false)
  })
  it('lets the user override it', () => {
    expect(living('living', ['birth', '1800'])).toBe(true)
    expect(living('deceased', ['birth', '1990'])).toBe(false)
  })
})

describe('relationships', () => {
  const family = () => {
    const tree = emptyTree()
    const [dad, mum, second, child, half] = ['Dad', 'Mum', 'Second', 'Child', 'Half'].map((firstName) =>
      addPerson(tree, { firstName })
    ) as [string, string, string, string, string]
    const first = addUnion(tree, [dad, mum], { status: 'divorced' })
    const later = addUnion(tree, [dad, second], { status: 'married' })
    addChild(tree, first, child)
    addChild(tree, later, half)
    return { tree, dad, mum, second, child, half, first, later }
  }

  it('keeps the children of each relationship apart', () => {
    const { tree, first, later, child, half } = family()
    expect(tree.unions[first]!.children.map((c) => c.personId)).toEqual([child])
    expect(tree.unions[later]!.children.map((c) => c.personId)).toEqual([half])
  })

  it('leaves no broken links after a delete', () => {
    const { tree, dad, mum, child, first, later } = family()
    setHomePerson(tree, dad)
    deletePerson(tree, dad)
    expect(tree.info.tree.homePersonId).toBeNull()
    expect(tree.unions[first]).toMatchObject({ partnerIds: [mum], children: [{ personId: child }] })
    deletePerson(tree, child)
    expect(tree.unions[first]).toBeUndefined()
    expect(tree.unions[later]).toBeDefined()
  })

  it('keeps a childless couple when a child is unlinked', () => {
    const { tree, first, child } = family()
    removeChild(tree, first, child)
    expect(tree.unions[first]).toBeDefined()
  })

  it('refuses loops, however they are made', () => {
    const { tree, dad, mum, child } = family()
    const own = addUnion(tree, [child])
    expect(() => addChild(tree, own, dad)).toThrow('own ancestor')
    const orphan = addPerson(tree)
    const other = addUnion(tree, [orphan])
    addChild(tree, other, mum)
    expect(() => addPartner(tree, other, child)).toThrow('own ancestor')
    expect(() => addUnion(tree, [dad, dad])).toThrow()
  })
})

describe('undo and redo', () => {
  it('restores exactly what was there, including a deleted family', () => {
    let h = newHistory(emptyTree())
    h = applyEdit(h, 'Family', (t) => {
      addPerson(t, { id: 'a' })
      addPerson(t, { id: 'b' })
      addUnion(t, ['a', 'b'], { id: 'u' })
    })
    const full = h.tree
    h = applyEdit(h, 'Delete', (t) => deletePerson(t, 'a'))
    expect(h.tree.unions).toEqual({})
    h = undoEdit(h)
    expect(h.tree).toBe(full)
    h = redoEdit(h)
    expect(h.tree.persons.a).toBeUndefined()
    h = applyEdit(undoEdit(h), 'Other', (t) => addPerson(t))
    expect(h.redo).toEqual([])
  })

  it('changes nothing when an edit fails half way', () => {
    const h = newHistory(emptyTree())
    expect(() =>
      applyEdit(h, 'Bad', (t) => {
        addPerson(t)
        throw new Error('stop')
      })
    ).toThrow('stop')
    expect(h.tree.persons).toEqual({})
  })

  it('writes only the records that changed', () => {
    let h = newHistory(emptyTree())
    h = applyEdit(h, 'Two', (t) => {
      addPerson(t, { id: 'a' })
      addPerson(t, { id: 'b' })
    })
    const next = applyEdit(h, 'Rename', (t) => {
      t.persons.a!.firstName = 'Ann'
      delete t.persons.b
    })
    expect(diffTrees(h.tree, next.tree)).toMatchObject([
      { table: 'persons', id: 'a', kind: 'put', data: { firstName: 'Ann' } },
      { table: 'persons', id: 'b', kind: 'delete' }
    ])
  })
})
