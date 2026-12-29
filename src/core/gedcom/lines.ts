/** The GEDCOM file format itself: numbered lines that nest inside each other. */

export interface Node {
  tag: string
  /** This record's own id, without the @ signs. */
  xref: string
  value: string
  /** The id of another record, when the value is a link to one. */
  link: string
  children: Node[]
}

const LINE = /^\s*(\d{1,2})[ \t]+(?:@([^@\s][^@]*)@[ \t]+)?([^\s@]+)(?: (.*))?$/

/** Reads the whole file as a list of records. */
export function parseLines(text: string): Node[] {
  const records: Node[] = []
  const open: Node[] = []
  for (const line of text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)) {
    if (!line.trim()) continue
    const match = LINE.exec(line)
    const last = open.at(-1)
    if (!match) {
      // Some programs break a long note over lines without numbering them.
      if (!last) throw new Error('This is not a GEDCOM file.')
      last.value += `\n${line}`
      continue
    }
    const tag = match[3]!.toUpperCase()
    const raw = match[4] ?? ''
    if (records.length === 0 && open.length === 0 && tag !== 'HEAD') throw new Error('This is not a GEDCOM file.')

    const level = Math.min(Number(match[1]), open.length)
    open.length = level
    const parent = open.at(-1)
    if (parent && (tag === 'CONC' || tag === 'CONT')) {
      parent.value += (tag === 'CONT' ? '\n' : '') + unescape(raw)
      // Keeps a lower line from attaching itself to the note.
      continue
    }
    const link = /^@([^@#]+)@\s*$/.exec(raw)?.[1] ?? ''
    const node: Node = { tag, xref: match[2]?.trim() ?? '', value: link ? '' : unescape(raw), link, children: [] }
    if (parent) parent.children.push(node)
    else records.push(node)
    open.push(node)
  }
  if (records.length === 0) throw new Error('This is not a GEDCOM file.')
  return records
}

const unescape = (value: string) => value.replaceAll('@@', '@')

export const child = (node: Node | undefined, ...tags: string[]): Node | undefined => node?.children.find((c) => tags.includes(c.tag))
export const childrenWith = (node: Node, ...tags: string[]): Node[] => node.children.filter((c) => tags.includes(c.tag))
export const valueOf = (node: Node | undefined, ...tags: string[]): string => child(node, ...tags)?.value.trim() ?? ''

/** Longest value on one line. The standard allows 255 characters in all, and an @ is written as two. */
const MAX = 120

/** Writes one line, splitting long or multi-line text the way the standard asks. */
export function line(level: number, tag: string, value = ''): string[] {
  const [first = '', ...rest] = value.split(/\r\n|\n|\r/)
  return [...pieces(level, tag, level + 1, first), ...rest.flatMap((text) => pieces(level + 1, 'CONT', level + 1, text))]
}

function pieces(level: number, tag: string, nextLevel: number, text: string): string[] {
  const lines: string[] = []
  let left = [...text]
  while (left.length > MAX) {
    let end = MAX
    // Spaces at a join get lost in some programs.
    while (end > 1 && (/\s/.test(left[end]!) || /\s/.test(left[end - 1]!))) end--
    if (end === 1) end = MAX
    lines.push(left.slice(0, end).join(''))
    left = left.slice(end)
  }
  lines.push(left.join(''))
  return lines.map((part, i) => {
    const start = i === 0 ? `${level} ${tag}` : `${nextLevel} CONC`
    return part ? `${start} ${part.replaceAll('@', '@@')}` : start
  })
}

/** Turns the file's bytes into text, whichever of the usual encodings it uses. */
export function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  if (bytes[0] === 0x30 && bytes[1] === 0) return new TextDecoder('utf-16le').decode(bytes)
  try {
    // What the file says about itself is often wrong, but text in another encoding is hardly ever valid UTF-8.
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    const text = new TextDecoder('windows-1252').decode(bytes)
    return /^\s*1 CHAR ANSEL/im.test(text.slice(0, 5000)) ? decodeAnsel(bytes) : text
  }
}

const ANSEL: Record<number, string> = {
  0xa1: 'Ł', 0xa2: 'Ø', 0xa3: 'Đ', 0xa4: 'Þ', 0xa5: 'Æ', 0xa6: 'Œ', 0xa7: 'ʹ', 0xa8: '·', 0xa9: '♭', 0xaa: '®', 0xab: '±', 0xac: 'Ơ',
  0xad: 'Ư', 0xae: 'ʼ', 0xb0: 'ʻ', 0xb1: 'ł', 0xb2: 'ø', 0xb3: 'đ', 0xb4: 'þ', 0xb5: 'æ', 0xb6: 'œ', 0xb7: 'ʺ', 0xb8: 'ı', 0xb9: '£',
  0xba: 'ð', 0xbc: 'ơ', 0xbd: 'ư', 0xc0: '°', 0xc1: 'ℓ', 0xc2: '℗', 0xc3: '©', 0xc4: '♯', 0xc5: '¿', 0xc6: '¡', 0xcf: 'ß'
}
/** Accents, which ANSEL puts before the letter instead of after. */
const ACCENTS: Record<number, string> = {
  0xe0: '\u0309', 0xe1: '\u0300', 0xe2: '\u0301', 0xe3: '\u0302', 0xe4: '\u0303', 0xe5: '\u0304', 0xe6: '\u0306', 0xe7: '\u0307',
  0xe8: '\u0308', 0xe9: '\u030c', 0xea: '\u030a', 0xed: '\u0315', 0xee: '\u030b', 0xef: '\u0310', 0xf0: '\u0327', 0xf1: '\u0328',
  0xf2: '\u0323', 0xf3: '\u0324', 0xf4: '\u0325', 0xf5: '\u0333', 0xf6: '\u0332', 0xf7: '\u0326', 0xf8: '\u031c', 0xf9: '\u032e'
}

function decodeAnsel(bytes: Uint8Array): string {
  let text = ''
  let accents = ''
  for (const byte of bytes) {
    const accent = ACCENTS[byte]
    if (accent) {
      accents += accent
      continue
    }
    text += (byte < 0x80 ? String.fromCharCode(byte) : (ANSEL[byte] ?? '\ufffd')) + accents
    accents = ''
  }
  return text.normalize('NFC')
}
