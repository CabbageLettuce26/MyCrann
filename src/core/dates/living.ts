import type { Person } from '../model/types'
import { latestYear } from './dates'

export const MAX_AGE = 110

/**
 * Whether to treat someone as living. When unsure the answer is yes,
 * because a wrong yes only hides details but a wrong no would share them.
 */
export function isLiving(person: Person, currentYear = new Date().getFullYear()): boolean {
  if (person.living !== 'auto') return person.living === 'living'
  if (person.events.some((e) => e.type === 'death' || e.type === 'burial')) return false

  for (const type of ['birth', 'christening'] as const) {
    const event = person.events.find((e) => e.type === type && latestYear(e.date) !== null)
    if (event) return currentYear - latestYear(event.date)! < MAX_AGE
  }
  return true
}
