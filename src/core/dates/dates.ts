/** Genealogy dates: exact, partial (month or year only), ABT, BEF, AFT, BET ... AND ... and FROM ... TO ... */

export interface DatePoint {
  year: number
  month?: number
  day?: number
}

export type ParsedDate =
  | { kind: 'exact' | 'about' | 'before' | 'after'; date: DatePoint }
  | { kind: 'between' | 'period'; from: DatePoint; to: DatePoint }

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

const PREFIXES: [RegExp, 'about' | 'before' | 'after'][] = [
  [/^(?:ABT|ABOUT|CIRCA|CA|C|EST|CAL)(?![A-Z])\.?\s*/, 'about'],
  [/^(?:BEF|BEFORE)(?![A-Z])\.?\s*/, 'before'],
  [/^(?:AFT|AFTER)(?![A-Z])\.?\s*/, 'after']
]

/** Returns null when the text is empty or not a date we understand. */
export function parseDate(text: string): ParsedDate | null {
  const input = text.trim().toUpperCase().replace(/\s+/g, ' ')
  if (!input) return null

  const between = /^(?:BET|BETWEEN)\b\.? (.+?) (?:AND|-) (.+)$/.exec(input)
  const range = between ?? /^FROM (.+?) TO (.+)$/.exec(input)
  if (range) {
    const from = parsePoint(range[1]!)
    const to = parsePoint(range[2]!)
    if (!from || !to || sortKey(from) > sortKey(to)) return null
    return { kind: between ? 'between' : 'period', from, to }
  }

  for (const [pattern, kind] of PREFIXES) {
    if (!pattern.test(input)) continue
    const date = parsePoint(input.replace(pattern, ''))
    return date && { kind, date }
  }

  const date = parsePoint(input)
  return date && { kind: 'exact', date }
}

/** Standard form, e.g. "ABT 1890" or "12 MAY 1895". This is also valid GEDCOM. */
export function formatDate(date: ParsedDate): string {
  if ('from' in date) {
    const [from, to] = [formatPoint(date.from), formatPoint(date.to)]
    return date.kind === 'period' ? `FROM ${from} TO ${to}` : `BET ${from} AND ${to}`
  }
  const prefix = { exact: '', about: 'ABT ', before: 'BEF ', after: 'AFT ' }[date.kind]
  return prefix + formatPoint(date.date)
}

/** Tidies text that is a date; leaves anything else exactly as typed so nothing is lost. */
export function normaliseDate(text: string): string {
  const parsed = parseDate(text)
  return parsed ? formatDate(parsed) : text.trim()
}

/** Best single year, for sorting and matching. */
export function dateYear(text: string): number | null {
  const parsed = parseDate(text)
  if (!parsed) return null
  if ('from' in parsed) return Math.round((parsed.from.year + parsed.to.year) / 2)
  return parsed.date.year
}

/** Latest year the date allows. An "after" date has no real limit, so its own year is used. */
export function latestYear(text: string): number | null {
  const parsed = parseDate(text)
  if (!parsed) return null
  return 'to' in parsed ? parsed.to.year : parsed.date.year
}

function parsePoint(text: string): DatePoint | null {
  let match = /^(\d{3,4})$/.exec(text)
  if (match) return checkPoint(Number(match[1]))

  match = /^([A-Z]+)\.? (\d{3,4})$/.exec(text)
  if (match) return checkPoint(Number(match[2]), monthNumber(match[1]!))

  match = /^(\d{1,2})(?:ST|ND|RD|TH)? ([A-Z]+)\.?,? (\d{3,4})$/.exec(text)
  if (match) return checkPoint(Number(match[3]), monthNumber(match[2]!), Number(match[1]))

  match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text)
  if (match) return checkPoint(Number(match[1]), Number(match[2]), Number(match[3]))

  // Day first, as written in Ireland.
  match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text)
  if (match) return checkPoint(Number(match[3]), Number(match[2]), Number(match[1]))

  return null
}

function monthNumber(name: string): number {
  if (name === 'SEPT') return 9
  const full = [
    'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
    'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'
  ]
  return Math.max(MONTHS.indexOf(name), full.indexOf(name)) + 1
}

function checkPoint(year: number, month?: number, day?: number): DatePoint | null {
  if (year < 1) return null
  if (month === undefined) return { year }
  if (month < 1 || month > 12) return null
  if (day === undefined) return { year, month }
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!
  if (day < 1 || day > days) return null
  return { year, month, day }
}

function formatPoint({ year, month, day }: DatePoint): string {
  return [day, month && MONTHS[month - 1], year].filter(Boolean).join(' ')
}

function sortKey({ year, month = 0, day = 0 }: DatePoint): number {
  return year * 10000 + month * 100 + day
}

/** A number for putting dates in order. "Before" sorts just ahead of its date and "after" just behind. */
export function dateOrder(text: string): number | null {
  const parsed = parseDate(text)
  if (!parsed) return null
  if ('from' in parsed) return sortKey(parsed.from)
  const shift = { exact: 0, about: 0, before: -0.5, after: 0.5 }[parsed.kind]
  return sortKey(parsed.date) + shift
}
