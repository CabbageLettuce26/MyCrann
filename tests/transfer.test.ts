import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { importMedia } from '../electron/services/media'
import { Storage } from '../electron/services/storage'
import { openAutomatic, openFile, safeName, saveArchive, saveGedcom } from '../electron/services/transfer'
import { diffTrees } from '../src/core/history/history'
import { addPerson, newEvent } from '../src/core/model/edits'
import { emptyTree, type Tree } from '../src/core/model/types'

let dir: string
let stores: Storage[]
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mycrann-test-'))
  stores = []
})
afterEach(() => {
  stores.forEach((s) => s.endSession())
  rmSync(dir, { recursive: true, force: true })
})

function open(name: string): Storage {
  const store = Storage.open(join(dir, name))
  stores.push(store)
  return store
}

/** A tree with two people and two photos that have the same name. */
function filled(name = 'one'): { store: Storage; tree: Tree } {
  const store = open(name)
  const tree = emptyTree()
  tree.info.tree = { id: 'tree', name: 'Test: tree', homePersonId: 'a' }
  for (const folder of ['x', 'y']) {
    mkdirSync(join(dir, folder), { recursive: true })
    writeFileSync(join(dir, folder, 'photo.jpg'), `picture ${folder} ÿ`)
  }
  const media = importMedia([join(dir, 'x', 'photo.jpg'), join(dir, 'y', 'photo.jpg')], store.mediaDir)
  for (const m of media) tree.media[m.id] = m
  addPerson(tree, { id: 'a', firstName: 'Bríd', events: [newEvent('death', { id: 'd', date: '1900' })], mediaIds: media.map((m) => m.id), profileMediaId: media[1]!.id })
  addPerson(tree, { id: 'b', firstName: 'Living', biography: 'SECRET' })
  store.save(diffTrees(emptyTree(), tree))
  store.saveSetting('notDuplicates', ['a|b'])
  return { store, tree }
}
const pictures = (store: Storage) => readdirSync(store.mediaDir).map((f) => readFileSync(join(store.mediaDir, f), 'utf8')).sort()

it('restores a full backup on another computer, photos and all', async () => {
  const { store, tree } = filled()
  const path = join(dir, 'backup.json')
  expect(await saveArchive(path, store)).toEqual({ path, leftOut: [] })
  // Any program can read it as ordinary JSON.
  expect(JSON.parse(readFileSync(path, 'utf8'))).toMatchObject({ app: 'MyCrann', tree, fileCount: 2 })

  const other = open('two')
  const { preview, accept } = await openFile(path, other)
  expect(preview).toMatchObject({ kind: 'backup', treeName: 'Test: tree', people: 2, media: 2, notes: [] })
  expect(readdirSync(other.mediaDir)).toEqual([])
  expect(await accept()).toEqual({ tree, notDuplicates: ['a|b'], notes: [] })
  expect(pictures(other)).toEqual(['picture x ÿ', 'picture y ÿ'])
})

it('says which photos were missing from a backup', async () => {
  const { store, tree } = filled()
  const [first] = Object.values(tree.media)
  rmSync(join(store.mediaDir, first!.fileName))
  const path = join(dir, 'backup.json')
  expect((await saveArchive(path, store)).leftOut).toEqual(['photo'])
  const other = open('two')
  expect((await (await openFile(path, other)).accept()).notes).toEqual(['1 photo or document is missing from this backup.'])
})

it('refuses damaged, cut short, newer and unrelated files, and changes nothing', async () => {
  const { store } = filled()
  const path = join(dir, 'backup.json')
  await saveArchive(path, store)
  const good = readFileSync(path, 'utf8')
  const other = open('two')
  const lines = good.split('\n')
  const attempts: [string, string][] = [
    ['', 'not a MyCrann backup'],
    ['{"some":"json"}', 'not a MyCrann backup'],
    ['not json', 'not a MyCrann backup'],
    [good.replace('"format":1', '"format":9'), 'newer version'],
    [lines.slice(0, 5).join('\n'), 'incomplete'],
    [good.slice(0, good.length - 60), 'damaged'],
    [good.replace(/"data":"..../, '"data":"AAAA'), 'photo in this backup is damaged']
  ]
  for (const [text, message] of attempts) {
    writeFileSync(path, text)
    await expect(openFile(path, other)).rejects.toThrow(message)
  }
  expect(readdirSync(other.mediaDir)).toEqual([])
})

it('never writes a photo outside the media folder', async () => {
  const { store } = filled()
  const path = join(dir, 'backup.json')
  await saveArchive(path, store)
  writeFileSync(path, readFileSync(path, 'utf8').replace(/"name":"[^"]+\.jpg"/, '"name":"../../evil.jpg"'))
  const { accept } = await openFile(path, open('two'))
  await expect(accept()).rejects.toThrow('not a stored media file')
  expect(readdirSync(dir)).not.toContain('evil.jpg')
})

it('keeps the old backup when writing a new one fails', async () => {
  const { store } = filled()
  const path = join(dir, 'backup.json')
  writeFileSync(path, 'old')
  mkdirSync(`${path}.partial`)
  await expect(saveArchive(path, store)).rejects.toThrow()
  expect(readFileSync(path, 'utf8')).toBe('old')
})

it('goes back to an automatic backup, after backing up the present', async () => {
  const { store, tree } = filled()
  store.backUpNow()
  const [name] = store.load().backups
  store.save([{ table: 'persons', id: 'b', kind: 'delete' }])
  const { preview, accept } = openAutomatic(name!, store)
  expect(preview.people).toBe(2)
  expect(Math.abs(Date.now() - Date.parse(preview.created))).toBeLessThan(10_000)
  expect(await accept()).toEqual({ tree, notDuplicates: ['a|b'], notes: [] })
  expect(store.load().backups).toHaveLength(2)
  expect(() => openAutomatic('../tree.db', store)).toThrow('no longer there')
})

it('moves a tree through GEDCOM with its photos', async () => {
  const { store } = filled()
  const path = join(dir, 'out.ged')
  await saveGedcom(path, store, { hideLiving: false, photos: true }, '1')
  expect(readdirSync(join(dir, 'out media')).sort()).toEqual(['photo 2.jpg', 'photo.jpg'])
  const other = open('two')
  const { preview, accept } = await openFile(path, other)
  expect(preview).toMatchObject({ kind: 'gedcom', people: 2, media: 2, notes: [] })
  const { tree } = await accept()
  expect(pictures(other)).toEqual(['picture x ÿ', 'picture y ÿ'])
  const person = Object.values(tree.persons)[0]!
  expect(readFileSync(join(other.mediaDir, tree.media[person.profileMediaId!]!.fileName), 'utf8')).toBe('picture y ÿ')

  // A second export leaves the first folder alone.
  await saveGedcom(path, store, { hideLiving: true, photos: true }, '1')
  expect(readdirSync(dir)).toEqual(expect.arrayContaining(['out media', 'out media 2']))
  expect(readFileSync(path, 'utf8')).not.toContain('SECRET')
})

it('finds photos beside the file, keeps web links and never reaches another computer', async () => {
  mkdirSync(join(dir, 'x'))
  writeFileSync(join(dir, 'x', 'old.jpg'), 'pic')
  writeFileSync(join(dir, 'x', 'notes.exe'), 'no')
  const paths = ['D:\\Gone\\old.jpg', 'https://example.com/a.jpg', '\\\\server\\share\\old.jpg', 'notes.exe', 'lost.png']
  const path = join(dir, 'x', 'in.ged')
  writeFileSync(path, ['0 HEAD', '0 @I1@ INDI', '1 NAME A /B/', ...paths.flatMap((p) => ['1 OBJE', `2 FILE ${p}`]), '0 TRLR'].join('\n'))
  const { preview, accept } = await openFile(path, open('one'))
  expect(preview.media).toBe(1)
  expect(preview.notes).toEqual([expect.stringContaining('3 photos or documents could not'), expect.stringContaining('1 picture is only on the web')])
  const { tree } = await accept()
  expect(Object.values(tree.sources)[0]!.url).toBe('https://example.com/a.jpg')
  expect(Object.values(tree.persons)[0]!.citations).toHaveLength(1)
})

it('makes safe file names', () => {
  expect(safeName('Test: a/b?. ')).toBe('Test a b')
  expect(safeName('con')).toBe('con_')
})
