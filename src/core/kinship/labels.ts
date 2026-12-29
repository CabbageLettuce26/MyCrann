import type { Gender } from '../model/types'

/** A blood relationship, as steps up to the shared ancestor and back down. */
export interface Steps {
  up: number
  down: number
  half?: boolean
  adopted?: boolean
}

const pick = (gender: Gender, male: string, female: string, either: string) =>
  gender === 'male' ? male : gender === 'female' ? female : either

/** What the second person is to the first, e.g. "great-granduncle". */
export function bloodLabel({ up, down, half, adopted }: Steps, gender: Gender): string {
  const h = half ? 'half-' : ''
  if (up === 0 && down === 0) return 'same person'
  if (down === 0) {
    const parent = pick(gender, 'father', 'mother', 'parent')
    return up === 1 ? `${adopted ? 'adoptive ' : ''}${parent}` : `${greats(up - 2)}grand${parent}`
  }
  if (up === 0) {
    const child = pick(gender, 'son', 'daughter', 'child')
    return down === 1 ? `${adopted ? 'adopted ' : ''}${child}` : `${greats(down - 2)}grand${child}`
  }
  if (up === 1 && down === 1) return `${adopted ? 'adoptive ' : ''}${h}${pick(gender, 'brother', 'sister', 'sibling')}`
  if (down === 1) return h + generations(up - 2, pick(gender, 'uncle', 'aunt', 'aunt or uncle'))
  if (up === 1) return h + generations(down - 2, pick(gender, 'nephew', 'niece', 'niece or nephew'))
  const removed = Math.abs(up - down)
  const times = ['', ' once removed', ' twice removed'][removed] ?? ` ${removed} times removed`
  return `${half ? 'half ' : ''}${ordinal(Math.min(up, down) - 1)} cousin${times}`
}

/** Uncle, granduncle, great-granduncle. */
function generations(extra: number, word: string): string {
  if (extra === 0) return word
  return greats(extra - 1) + word.split(' or ').map((w) => `grand${w}`).join(' or ')
}

function greats(count: number): string {
  if (count <= 2) return 'great-'.repeat(count)
  return `${ordinal(count)} great-`
}

export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13
  return `${n}${teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`
}

export function spouseWord(gender: Gender): string {
  return pick(gender, 'husband', 'wife', 'spouse')
}
