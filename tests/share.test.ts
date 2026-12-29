import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { deleteSite, writeSite } from '../electron/services/share'
import { addChild, addMedia, addPerson, addUnion, newEvent } from '../src/core/model/edits'
import { emptyTree } from '../src/core/model/types'
import { isToken, newToken, shareLink } from '../src/core/share/link'
import { isLocked, pack, unpack } from '../src/core/share/pack'
import { shareTree } from '../src/core/share/prepare'

const all = { hideLiving: true, photos: true, stories: true }

function family() {
  const tree = emptyTree()
  const citation = (id: string, eventId: string | null = null) => ({ id, sourceId: `source-${id}`, eventId, detail: `SECRET-${id}` })
  for (const id of ['old', 'wed', 'kid']) tree.sources[`source-${id}`] = { id: `source-${id}`, title: `Title ${id}`, url: '', notes: '' }
  addMedia(
    tree,
    ['grave', 'both', 'loose', 'will'].map((id) => ({
      id, fileName: `${id}.jpg`, originalName: 'SECRET-file.jpg', mimeType: id === 'will' ? 'application/pdf' : 'image/jpeg', title: id, date: '', notes: ''
    }))
  )
  addPerson(tree, { id: 'dad', firstName: 'Dad', gender: 'male', biography: 'Long ago', events: [newEvent('birth', { date: '1920', notes: 'At home' }), newEvent('death', { date: '1990' })], mediaIds: ['grave', 'both', 'will'], profileMediaId: 'both', citations: [citation('old')] })
  addPerson(tree, { id: 'mum', firstName: 'Mum', gender: 'female', events: [newEvent('birth', { date: '1 May 1950', place: 'SECRET-town' })], biography: 'SECRET-life' })
  addPerson(tree, { id: 'kid', firstName: 'Kid', gender: 'male', nicknames: ['SECRET-nick'], events: [newEvent('birth', { date: '1980' })], mediaIds: ['both'], citations: [citation('kid')] })
  const union = addUnion(tree, ['dad', 'mum'], { status: 'divorced', marriageDate: 'SECRET-day', marriagePlace: 'SECRET-church', endDate: 'SECRET-end', notes: 'SECRET-note' })
  addChild(tree, union, 'kid', 'adopted')
  tree.persons.dad!.citations.push(citation('wed', union))
  return tree
}

it('leaves nothing private about living people in the shared copy', () => {
  const tree = family()
  const before = JSON.stringify(tree)
  const copy = shareTree(tree, all, 2026)
  const text = JSON.stringify(copy)
  expect(text.replace('SECRET-old', '')).not.toMatch(/SECRET|1950|1980|adopted|divorced/)
  expect(Object.keys(copy.persons)).toHaveLength(3)
  expect(copy.persons.dad!.biography).toBe('Long ago')
  // The photo with a living person in it goes, and so does the document.
  expect(Object.keys(copy.media)).toEqual(['grave'])
  expect(copy.persons.dad!.profileMediaId).toBeNull()
  expect(Object.keys(copy.sources)).toEqual(['source-old'])
  expect(JSON.stringify(tree)).toBe(before)
})

it('leaves out photos and free text when asked, and anything not on show', () => {
  const copy = shareTree(family(), { hideLiving: false, photos: false, stories: false }, 2026)
  expect(copy.media).toEqual({})
  expect(copy.sources).toEqual({})
  expect(JSON.stringify(copy)).not.toMatch(/Long ago|At home|SECRET-(life|note|old)/)
  expect(copy.persons.mum!.events[0]!.date).toBe('1 May 1950')
  // Files linked to nobody never appear on the page, so they are not in it either.
  expect(Object.keys(shareTree(family(), { ...all, hideLiving: false }, 2026).media).sort()).toEqual(['both', 'grave'])
})

it('packs and unpacks a tree, locked or not', async () => {
  const tree = family()
  tree.persons.dad!.biography = 'Séamus Ó Néill 🌳 </script>'.repeat(5000)
  const open = await pack(tree, '')
  expect(isLocked(open)).toBe(false)
  expect(await unpack(open)).toEqual(tree)

  const locked = await pack(tree, 'green café boat')
  expect(isLocked(locked)).toBe(true)
  expect(await unpack(locked, 'wrong password')).toBeNull()
  // The same word typed on a device that writes é as two characters.
  expect(await unpack(locked, ' green cafe\u0301 boat ')).toEqual(tree)
  // Never the same twice, so two copies cannot be compared.
  expect(await pack(tree, 'green café boat')).not.toBe(locked)
})

it('makes links from whatever address is typed', () => {
  const token = newToken()
  expect(isToken(token)).toBe(true)
  expect(newToken()).not.toBe(token)
  const link = `https://roe.netlify.app/${token}/`
  for (const typed of ['roe.netlify.app', ' https://roe.netlify.app/ ', 'http://roe.netlify.app', link, `${link}index.html`, `https://roe.netlify.app/${newToken()}`]) {
    expect(shareLink(typed, token)).toBe(link)
  }
  expect(shareLink('https://example.com/roe', token)).toBe(`https://example.com/roe/${token}/`)
  for (const typed of ['', 'roe', 'not a site', 'javascript:alert(1)']) expect(shareLink(typed, token)).toBeNull()
})

const folders: string[] = []
afterEach(() => Promise.all(folders.splice(0).map((f) => rm(f, { recursive: true, force: true }))))

it('writes the website, and removes only its own files', async () => {
  const base = await mkdtemp(join(tmpdir(), 'mycrann-share-'))
  folders.push(base)
  const template = join(base, 'template.html')
  await writeFile(template, '<p>TREE_GOES_HERE</p>')
  const folder = join(base, 'site')
  const [first, second] = [newToken(), newToken()]
  await writeSite(folder, template, first, '{"a":"</script>$&"}')
  const page = await writeSite(folder, template, second, '{"a":"</script>$&"}')
  const html = await readFile(page, 'utf8')
  expect(html).not.toContain('</script>')
  expect(JSON.parse(html.slice(3, -4))).toEqual({ a: '</script>$&' })
  expect((await readdir(folder)).sort()).toEqual([second, '_headers', 'index.html'].sort())
  // The front page must not give the link away.
  for (const name of ['_headers', 'index.html']) expect(await readFile(join(folder, name), 'utf8')).not.toContain(second)
  await expect(writeSite(folder, template, '../../evil', '{}')).rejects.toThrow()

  await writeFile(join(folder, 'mine.txt'), 'keep')
  await deleteSite(folder)
  expect(await readdir(folder)).toEqual(['mine.txt'])
  await rm(join(folder, 'mine.txt'))
  await deleteSite(folder)
  expect(await readdir(base)).toEqual(['template.html'])
})
