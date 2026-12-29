import { birthYear, deathYear } from './model/family'
import { fullName } from './model/edits'
import type { Person, Tree } from './model/types'

interface Entry {
  words: string[]
  years: string[]
  sortName: string
}

const entries = new WeakMap<Person, Entry>()

/** Lower case with accents and apostrophes removed, so "obriain" finds "Ó Briain". */
export function simplify(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase()
}

const splitWords = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean)

function entryFor(person: Person): Entry {
  let entry = entries.get(person)
  if (!entry) {
    const names = [fullName(person), ...person.nicknames, ...person.alternateNames].map(simplify)
    entry = {
      words: names.flatMap((name) => {
        const words = splitWords(name)
        // Neighbours are joined too, so "obrien" also finds "O Brien".
        return [...words, ...words.slice(1).map((word, i) => words[i]! + word)]
      }),
      years: [birthYear(person), deathYear(person)].filter((y) => y !== null).map(String),
      sortName: simplify(`${person.lastName || '\uffff'} ${person.firstName} ${person.middleName}`)
    }
    entries.set(person, entry)
  }
  return entry
}

/** People matching every word typed. Years work too, e.g. "murphy 1890". */
export function searchPeople(tree: Tree, query: string, limit = Infinity): Person[] {
  const terms = splitWords(simplify(query))
  const found: { person: Person; score: number; entry: Entry }[] = []
  for (const person of Object.values(tree.persons)) {
    const entry = entryFor(person)
    let score = 0
    const matches = terms.every((term) => {
      if (entry.words.includes(term)) score += 2
      else if (entry.words.some((word) => word.startsWith(term))) score += 1
      else return /^\d+$/.test(term) && entry.years.some((year) => year.startsWith(term))
      return true
    })
    if (matches) found.push({ person, score, entry })
  }
  return found
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.entry.sortName.localeCompare(b.entry.sortName) ||
        (birthYear(a.person) ?? 9999) - (birthYear(b.person) ?? 9999)
    )
    .slice(0, limit)
    .map((f) => f.person)
}
