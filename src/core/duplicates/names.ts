import { simplify } from '../search'

/** Everyday forms of the same first name, as found in Irish records. */
const GROUPS = [
  'bridget brigid bride breda bridie biddy delia bridgit briget brid',
  'mary maria molly maura maire may mamie polly',
  'catherine katherine kate katie cathy kathleen catharine kitty cait caitlin kathy',
  'elizabeth eliza liz lizzie betty bessie beth elisabeth lizzy eilis',
  'margaret maggie peggy peg madge mairead margt rita',
  'anne ann annie anna nancy hannah nan',
  'honor honora nora norah nora onora honoria nonie',
  'ellen helen eleanor elleanora eleanora nell nellie elenora eileen ellie',
  'johanna joanna joan hanna',
  'sarah sally sara',
  'susan susanna susannah susie',
  'julia judith judy',
  'winifred winny winnie una',
  'jane jennie jenny sinead',
  'patrick pat paddy patk patt padraig patsy',
  'michael mick mike micheal michl mickey',
  'john jack johnny sean jno johnnie',
  'james jim jimmy seamus jas jimmie',
  'thomas tom tommy thos tomas',
  'william bill billy will willie wm liam',
  'edward ned eddie ted edmund edmond eamon',
  'daniel dan danny danl donal',
  'peter pete peadar',
  'joseph joe joey jos',
  'martin mairtin mart',
  'francis frank',
  'bernard barney bryan brian',
  'henry harry',
  'charles charlie chas',
  'robert bob bobby robt',
  'hugh hughie',
  'laurence lawrence larry',
  'andrew andy',
  'matthew matt mathew',
  'timothy tim thady thaddeus',
  'denis dennis dinny',
  'christopher christy chris kit',
  'richard dick richd'
]

const CANONICAL = new Map(GROUPS.flatMap((group) => {
  const names = group.split(' ')
  return names.map((name): [string, string] => [name, names[0]!])
}))

/** The usual form of a first name: "Biddy" gives "bridget". */
export function canonicalFirst(name: string): string {
  const first = simplify(name).split(/[^\p{L}]+/u).find(Boolean) ?? ''
  return CANONICAL.get(first) ?? first
}

/** A surname without O, Mc or Mac, so that "O'Brien" and "Brien" agree. */
export function bareSurname(name: string): string {
  const text = simplify(name).replace(/[^\p{L} ]/gu, '')
  const bare = text.replace(/^o (?=\w)/, '').replace(/^ma?c ?(?=\w{3})/, '').replace(/ /g, '')
  // Accents and apostrophes are already gone, so "O'Brien" is now "obrien".
  return /^o['’]/i.test(name.trim()) ? bare.replace(/^o/, '') : bare
}

/** How alike two words are, from 0 to 1 (Jaro-Winkler). Good at small spelling differences. */
export function similarity(a: string, b: string): number {
  if (a === b) return 1
  if (!a || !b) return 0
  const reach = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1)
  const usedB = new Array<boolean>(b.length).fill(false)
  const matchedA: string[] = []
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - reach); j < Math.min(b.length, i + reach + 1); j++) {
      if (usedB[j] || a[i] !== b[j]) continue
      usedB[j] = true
      matchedA.push(a[i]!)
      break
    }
  }
  const m = matchedA.length
  if (m === 0) return 0
  const matchedB = [...b].filter((_, j) => usedB[j])
  const swaps = matchedA.filter((letter, i) => letter !== matchedB[i]).length / 2
  const jaro = (m / a.length + m / b.length + (m - swaps) / m) / 3
  let prefix = 0
  while (prefix < 4 && a[prefix] && a[prefix] === b[prefix]) prefix++
  return jaro + prefix * 0.1 * (1 - jaro)
}
