import { describe, expect, it } from 'vitest'
import { generationNumbers, planSheet, OVERLAP, PAPERS, type PlanOptions } from '../src/core/print/plan'
import { escapeXml, pagesHtml, sheetMarkup, sheetSvg, turned } from '../src/core/print/sheet'
import { makeReport, REPORTS, type Block, type ReportType } from '../src/core/reports'
import { addChild, addPerson, addUnion, newEvent } from '../src/core/model/edits'
import { emptyTree } from '../src/core/model/types'

const all = { title: true, subtitle: true, footer: true, across: 1 }
const box = (width: number, height: number) => ({ left: -width / 3, right: (width * 2) / 3, top: -20, bottom: height - 20 })
const colours = { page: '#fff', ink: '#000', muted: '#666' }

describe('page layout', () => {
  const charts = [box(200, 72), box(5000, 700), box(900, 9000), box(300_000, 1200)]
  const options: PlanOptions[] = []
  for (const paper of Object.values(PAPERS)) {
    for (const landscape of [true, false]) {
      for (const has of [all, { ...all, title: false, subtitle: false, footer: false }]) {
        options.push({ ...has, layout: 'single', paper: turned(paper, landscape) })
        for (const across of [1, 2, 5]) options.push({ ...has, layout: 'tiled', paper: turned(paper, landscape), across })
      }
    }
  }
  options.push({ ...all, layout: 'free', paper: PAPERS.A4! })

  it('keeps the chart clear of the edges, title and footer', () => {
    for (const bounds of charts) {
      for (const o of options) {
        const p = planSheet(bounds, o)
        const left = p.origin.x + bounds.left * p.scale
        const right = p.origin.x + bounds.right * p.scale
        const top = p.origin.y + bounds.top * p.scale
        const bottom = p.origin.y + bounds.bottom * p.scale
        const slack = 1e-6
        if (o.layout === 'tiled') expect(left).toBeGreaterThan(p.scale)
        expect(left).toBeGreaterThan(-slack)
        expect(right).toBeLessThan(p.sheet.width + slack)
        expect(top).toBeGreaterThan((o.title ? p.subtitle.y : 0) - slack)
        expect(bottom).toBeLessThan((o.footer ? p.footer.y - p.footer.size : p.sheet.height) + slack)
      }
    }
  })

  it('covers the whole poster, with every join repeated on both pages', () => {
    for (const bounds of charts.slice(0, 3)) {
      for (const o of options.filter((o) => o.layout === 'tiled')) {
        const p = planSheet(bounds, o)
        if (p.columns * p.rows > 200) continue
        expect(p.tiles).toHaveLength(p.columns * p.rows)
        const last = p.tiles.at(-1)!
        expect(last.x + last.width).toBeCloseTo(p.sheet.width)
        expect(last.y + last.height).toBeCloseTo(p.sheet.height)
        for (const t of p.tiles) {
          const beside = p.tiles.find((n) => n.row === t.row && n.column === t.column + 1)
          if (beside) expect(t.x + t.width - beside.x).toBeCloseTo(OVERLAP)
          const below = p.tiles.find((n) => n.column === t.column && n.row === t.row + 1)
          if (below) expect(t.y + t.height - below.y).toBeCloseTo(OVERLAP)
        }
      }
    }
  })

  it('does not waste a row', () => {
    const p = planSheet(box(1000, 300), { ...all, layout: 'tiled', paper: PAPERS.A4!, across: 3 })
    expect([p.columns, p.rows]).toEqual([3, 1])
  })
})

it('numbers generations', () => {
  expect([-2, -1, 0].map(generationNumbers([-2, -1, 0]))).toEqual([3, 2, 1])
  expect([-1, 0, 1].map(generationNumbers([-1, 0, 1]))).toEqual([1, 2, 3])
})

it('writes safe files whatever is typed in the title', () => {
  const p = planSheet(box(1000, 300), { ...all, layout: 'tiled', paper: PAPERS.A4!, across: 3 })
  const nasty = '</text><script>x</script> & "Roe\'s"\u0001'
  const markup = sheetMarkup(p, '<g/>', { title: nasty, subtitle: '', footer: '1 May' }, colours)
  const svg = sheetSvg(p, markup, colours)
  const html = pagesHtml(p, markup, colours, nasty)
  for (const text of [svg, html]) {
    expect(text).not.toContain('<script')
    expect(text).not.toContain('\u0001')
  }
  expect(html.match(/<div>/g)).toHaveLength(3)
  expect(html).toContain('Page 2 of 3: row 1, column 2')
  expect(escapeXml('Bríd & Co')).toBe('Bríd &#38; Co')
})

describe('reports', () => {
  const tree = emptyTree()
  const add = (id: string, gender: 'male' | 'female', born = '', died = '') =>
    addPerson(tree, { id, firstName: id, lastName: 'Roe', gender, events: [...(born ? [newEvent('birth', { date: born, place: 'Town' })] : []), ...(died ? [newEvent('death', { date: died })] : [])] })
  add('Dad', 'male', '1850', '1900')
  add('Mum', 'female', '1855', '1901')
  add('Gran', 'female')
  add('Me', 'male', '1880', '1950')
  add('Sis', 'female', '1882', '1960')
  add('Cousin', 'female', '1885', '1950')
  add('Kid', 'male', '1910', '1990')
  addChild(tree, addUnion(tree, ['Gran']), 'Mum')
  const u = addUnion(tree, ['Mum', 'Dad'], { status: 'divorced', marriageDate: '1878', endDate: '1890' })
  addChild(tree, u, 'Sis')
  addChild(tree, u, 'Me')
  // Sis and Me both descend from Mum, so their families meet again in Kid.
  addChild(tree, addUnion(tree, ['Sis']), 'Cousin')
  addChild(tree, addUnion(tree, ['Me', 'Cousin'], { status: 'married' }), 'Kid')
  tree.sources.s = { id: 's', title: 'Census', url: '', notes: '' }
  tree.persons.Me!.citations.push({ id: 'c', sourceId: 's', eventId: null, detail: 'p. 1' })

  const listed = (type: ReportType, id: string) =>
    makeReport(tree, type, id).blocks.filter((b) => b.type === 'person').map((b) => `${b.number} ${b.name}${b.lines.some((l) => /Same|Already/.test(l)) ? ' (again)' : ''}`)
  const rows = (type: ReportType, id = 'Me') => makeReport(tree, type, id).blocks.flatMap((b: Block) => (b.type === 'table' ? b.rows : []))

  it('numbers ancestors, pointing back at anyone repeated', () => {
    expect(listed('ancestors', 'Kid')).toEqual([
      '1 Kid Roe', '2 Me Roe', '3 Cousin Roe', '4 Dad Roe', '5 Mum Roe', '7 Sis Roe', '11 Gran Roe', '14 Dad Roe (again)', '15 Mum Roe (again)'
    ])
  })
  it('numbers descendants in order of birth', () => {
    expect(listed('descendants', 'Mum')).toEqual(['1 Mum Roe', '1.1 Me Roe', '1.1.1 Kid Roe', '1.2 Sis Roe', '1.2.1 Cousin Roe', '1.2.1.1 Kid Roe (again)'])
  })
  it('describes a family', () => {
    const { blocks } = makeReport(tree, 'family', 'Mum')
    expect(blocks).toContainEqual({ type: 'text', text: 'Married 1878, divorced 1890' })
    expect(rows('family', 'Mum')).toContainEqual(['Me Roe', '1880, Town', '1950', 'Cousin Roe'])
  })
  it('does not mistake a marriage date for a divorce date', () => {
    const parted = structuredClone(tree)
    for (const union of Object.values(parted.unions)) if (union.status === 'divorced') union.endDate = ''
    expect(makeReport(parted, 'family', 'Mum').blocks).toContainEqual({ type: 'text', text: 'Married 1878, divorced' })
  })
  it('lists what is missing', () => {
    expect(rows('missing')).toContainEqual(['Roe, Kid', '1910–1990', 'sources'])
    expect(rows('missing').some(([name]) => name === 'Roe, Me')).toBe(false)
  })
  it('makes every report, even for an empty tree', () => {
    for (const type of Object.keys(REPORTS) as ReportType[]) {
      expect(makeReport(tree, type, 'Me').blocks.length).toBeGreaterThan(0)
      if (type !== 'ancestors' && type !== 'descendants') expect(() => makeReport(emptyTree(), type, 'x')).not.toThrow()
    }
    expect(rows('sources')).toEqual([['Census', '', 'Me Roe']])
    expect(rows('everyone')).toHaveLength(7)
  })
})
