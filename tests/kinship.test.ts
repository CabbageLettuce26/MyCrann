import { describe, expect, it } from 'vitest'
import { bloodLabel } from '../src/core/kinship/labels'
import { findRelationships } from '../src/core/kinship/relationship'
import { layoutPath } from '../src/core/layout/path'
import { emptyTree, type ChildRelation, type Gender, type Tree, type UnionStatus } from '../src/core/model/types'
import { addChild, addPerson, addUnion, newEvent } from '../src/core/model/edits'
import { personTimeline, treeTimeline } from '../src/core/timeline'

/** "dad:m + mum:f > me, sis > divorced > adopted" is a couple, children, status and child link. */
function family(text: string): Tree {
  const tree = emptyTree()
  const person = (name: string) => {
    const [id, gender] = name.trim().split(':') as [string, string?]
    if (!tree.persons[id!]) {
      addPerson(tree, { id, firstName: id, gender: ({ m: 'male', f: 'female' }[gender ?? ''] ?? 'unknown') as Gender })
    }
    return id!
  }
  for (const line of text.trim().split('\n')) {
    const [parents, children = '', status = 'married', relation = 'biological'] = line.trim().split('>').map((p) => p.trim())
    const union = addUnion(tree, parents!.split('+').map(person), { status: status as UnionStatus })
    for (const child of children.split(',').filter(Boolean)) addChild(tree, union, person(child), relation as ChildRelation)
  }
  return tree
}
const label = (tree: Tree, a: string, b: string) => findRelationships(tree, a, b).map((r) => r.label).join(' / ')

describe('names of blood relationships', () => {
  it.each([
    [1, 0, 'father'], [2, 0, 'grandfather'], [3, 0, 'great-grandfather'], [4, 0, 'great-great-grandfather'], [5, 0, '3rd great-grandfather'],
    [0, 1, 'son'], [0, 2, 'grandson'], [0, 3, 'great-grandson'],
    [1, 1, 'brother'], [2, 1, 'uncle'], [3, 1, 'granduncle'], [4, 1, 'great-granduncle'], [1, 2, 'nephew'], [1, 4, 'great-grandnephew'],
    [2, 2, '1st cousin'], [3, 3, '2nd cousin'], [3, 4, '2nd cousin once removed'], [4, 2, '1st cousin twice removed'], [2, 6, '1st cousin 4 times removed'],
    [13, 13, '12th cousin']
  ])('%i up, %i down is a %s', (up, down, expected) => expect(bloodLabel({ up, down }, 'male')).toBe(expected))

  it('copes with unknown gender', () => {
    expect(bloodLabel({ up: 3, down: 1 }, 'unknown')).toBe('grandaunt or granduncle')
    expect(bloodLabel({ up: 1, down: 1, half: true }, 'female')).toBe('half-sister')
  })
})

describe('relationships in a tree', () => {
  const tree = family(`
    gg1:m + gg2:f > gramps:m, greatuncle:m
    gramps + gran:f > dad:m, uncle:m
    greatuncle + ga:f > dadcousin:f
    dadcousin + dc:m > second:f
    dad + mum:f > me:m, sis:f > divorced
    dad + stepmum:f > half:m
    stepmum + other:m > stepsis:f
    me + wife:f > kid:m
    wifedad:m + wifemum:f > wife, wifebro:m
    sis + sishusband:m > niece:f
    uncle + uncwife:f > cousin:m
    cousin + cousinwife:f >
    wifebro + wbwife:f >
    kid + kidwife:f >
    loner:m + lonely:f >
  `)

  it.each([
    ['me', 'dad', 'father'], ['dad', 'me', 'son'], ['me', 'sis', 'sister'], ['me', 'half', 'half-brother'],
    ['me', 'uncle', 'uncle'], ['uncle', 'niece', 'grandniece'], ['me', 'greatuncle', 'granduncle'], ['kid', 'greatuncle', 'great-granduncle'],
    ['me', 'cousin', '1st cousin'], ['me', 'second', '2nd cousin'], ['me', 'dadcousin', '1st cousin once removed'], ['kid', 'second', '2nd cousin once removed'],
    ['me', 'wife', 'wife'], ['dad', 'mum', 'ex-wife'], ['wife', 'me', 'husband'],
    ['me', 'stepmum', 'step-mother'], ['stepmum', 'me', 'step-son'], ['me', 'stepsis', 'step-sister'], ['kid', 'stepmum', 'step-grandmother'],
    ['me', 'wifedad', 'father-in-law'], ['wifemum', 'me', 'son-in-law'], ['me', 'wifebro', 'brother-in-law'], ['me', 'sishusband', 'brother-in-law'],
    ['me', 'kidwife', 'daughter-in-law'], ['me', 'uncwife', 'aunt by marriage'], ['me', 'cousinwife', 'wife of 1st cousin'],
    ['wife', 'uncle', 'husband’s uncle'], ['wife', 'second', 'husband’s 2nd cousin'],
    ['me', 'wbwife', 'connected through marriage'], ['me', 'loner', ''], ['me', 'me', 'same person']
  ])('%s to %s: %s', (a, b, expected) => expect(label(tree, a, b)).toBe(expected))

  it('gives the path through both shared grandparents', () => {
    const [cousin] = findRelationships(tree, 'me', 'cousin')
    expect(cousin!.path.map((s) => `${s.step} ${s.personId}`)).toEqual([
      'start me', 'parent dad', 'parent gramps', 'child uncle', 'child cousin'
    ])
    expect(cousin!.path[2]!.alsoId).toBe('gran')
  })

  it('every step of every path is a real link, and draws without overlaps', () => {
    const ids = Object.keys(tree.persons)
    for (const a of ids) {
      for (const b of ids) {
        for (const { path } of findRelationships(tree, a, b)) {
          expect(path[0]!.personId).toBe(a)
          expect(path.at(-1)!.personId).toBe(b)
          path.slice(1).forEach((step, i) => {
            const union = tree.unions[step.unionId!]!
            const [from, to] = [path[i]!.personId, step.personId]
            const child = (id: string) => union.children.some((c) => c.personId === id)
            const partner = (id: string) => union.partnerIds.includes(id)
            const real = { parent: child(from) && partner(to), child: partner(from) && child(to), partner: partner(from) && partner(to), start: false }
            expect(real[step.step], `${a} to ${b}: ${from} ${step.step} ${to}`).toBe(true)
          })
          const { nodes } = layoutPath(tree, path)
          nodes.forEach((n, i) => {
            for (const m of nodes.slice(i + 1)) expect(Math.abs(n.x - m.x) >= 200 || Math.abs(n.y - m.y) >= 72, `${a} to ${b}`).toBe(true)
          })
        }
      }
    }
  })
})

it('handles adoption, step and foster children', () => {
  const tree = family(`
    bio:m + biomum:f > me:m, natural:m
    adopter:m + adopter2:f > me, theirs:f > married > adopted
    foster:f > me > married > foster
    stepdad:m > me > married > step
  `)
  expect(label(tree, 'me', 'bio')).toBe('father')
  expect(label(tree, 'me', 'adopter')).toBe('adoptive father')
  expect(label(tree, 'adopter', 'me')).toBe('adopted son')
  expect(label(tree, 'me', 'foster')).toBe('foster mother')
  expect(label(tree, 'stepdad', 'me')).toBe('step-son')
  expect(label(tree, 'me', 'theirs')).toBe('adoptive sister')
})

it('says so when half or full cannot be known', () => {
  const tree = family('dad:m > a:m\ndad:m + mum:f > b:f')
  const [r] = findRelationships(tree, 'a', 'b')
  expect(r!.label).toBe('half-sister')
  expect(r!.notes[0]).toContain('may be full')
})

it('lists both links when cousins marry', () => {
  const tree = family('g:m + h:f > p:m, q:f\np > x:m\nq > y:f\nx + y > kid:f')
  expect(label(tree, 'x', 'y')).toBe('wife / 1st cousin')
  expect(label(tree, 'kid', 'x')).toBe('father')
})

describe('timeline', () => {
  const tree = family('dad:m + mum:f > me:m, sis:f\nme + wife:f > kid:m > divorced')
  const born = (id: string, date: string, died = '') =>
    tree.persons[id]!.events.push(newEvent('birth', { id: `b${id}`, date }), ...(died ? [newEvent('death', { id: `d${id}`, date: died })] : []))
  born('dad', '1860', '1905')
  born('mum', '1862', '1950')
  born('me', '1890', '1940')
  born('sis', '1888')
  born('kid', '10 MAY 1915')
  tree.persons.me!.events.push(newEvent('occupation', { id: 'job', label: 'Smith' }), newEvent('residence', { id: 'r', date: 'BEF 1915' }))
  Object.assign(Object.values(tree.unions)[1]!, { marriageDate: '1914', endDate: '1920' })

  it('covers a life in order, with family events that happened during it', () => {
    expect(personTimeline(tree, 'me').map((e) => `${e.age ?? '-'} ${e.title}`)).toEqual([
      '0 Birth', '15 Death of father dad', '24 Marriage to wife', '25 Residence', '25 Birth of son kid', '30 Divorce from wife', '50 Death', '- Occupation, Smith'
    ])
  })

  it('covers the whole tree', () => {
    const titles = treeTimeline(tree).map((e) => e.title)
    expect(titles[0]).toBe('dad: Birth')
    expect(titles).toContain('Marriage of me and wife')
    expect(titles.at(-1)).toBe('me: Occupation, Smith')
  })
})
