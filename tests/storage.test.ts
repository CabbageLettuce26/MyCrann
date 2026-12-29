import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { TreeDatabase } from '../electron/db/database'
import { KEEP_NEWEST, createBackup, listBackups } from '../electron/services/backup'
import { importMedia, mediaPath } from '../electron/services/media'
import { Storage } from '../electron/services/storage'
import type { RecordChange } from '../src/core/model/types'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mycrann-test-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const put = (id: string): RecordChange => ({ table: 'persons', id, kind: 'put', data: { id, firstName: 'Bríd' } })
const people = (s: Storage) => Object.keys(s.load().tree.persons).sort()

it('remembers everything after closing', () => {
  let s = Storage.open(dir)
  s.save([put('a'), put('b')])
  s.save([{ table: 'persons', id: 'b', kind: 'delete' }])
  s.saveSetting('theme', 'dark')
  s.endSession()
  s = Storage.open(dir)
  expect(s.load().tree.persons).toEqual({ a: { id: 'a', firstName: 'Bríd' } })
  expect(s.load().settings).toEqual({ theme: 'dark' })
  expect(s.load().notice).toBeNull()
  s.endSession()
})

it('saves all of a change or none of it', () => {
  const s = Storage.open(dir)
  const bad = { table: 'persons', id: 'x', kind: 'put', data: { id: 'other' } } as RecordChange
  expect(() => s.save([put('a'), bad])).toThrow('invalid')
  const circular: Record<string, unknown> = { id: 'c' }
  circular.self = circular
  expect(() => s.save([put('a'), { table: 'persons', id: 'c', kind: 'put', data: circular }])).toThrow()
  expect(people(s)).toEqual([])
  s.save([put('a')])
  expect(people(s)).toEqual(['a'])
  s.endSession()
})

it('backs up at the start and end of a session, but not an empty tree', () => {
  let s = Storage.open(dir)
  s.startSession()
  expect(s.load().backups).toHaveLength(0)
  s.save([put('a')])
  s.endSession()
  expect(listBackups(join(dir, 'backups'))).toHaveLength(1)
  s = Storage.open(dir)
  s.startSession()
  s.endSession()
  expect(listBackups(join(dir, 'backups'))).toHaveLength(2)
})

it.each(['damaged', 'missing'])('restores the newest good backup when the file is %s', (problem) => {
  let s = Storage.open(dir)
  s.save([put('a')])
  s.endSession()
  writeFileSync(join(dir, 'backups', 'mycrann-2999-01-01_00-00-00-000.db'), 'also broken, and newer')
  if (problem === 'damaged') writeFileSync(join(dir, 'tree.db'), 'x'.repeat(5000))
  else rmSync(join(dir, 'tree.db'))
  s = Storage.open(dir)
  expect(people(s)).toEqual(['a'])
  expect(s.load().notice).toContain(problem)
  s.endSession()
  const kept = readdirSync(dir).some((f) => f.startsWith('tree-damaged-'))
  expect(kept).toBe(problem === 'damaged')
})

it('leaves a tree from a newer version alone', () => {
  const path = join(dir, 'tree.db')
  const db = new DatabaseSync(path)
  db.exec('PRAGMA user_version = 99')
  db.close()
  expect(() => Storage.open(dir)).toThrow('newer version')
  expect(existsSync(path)).toBe(true)
})

it('keeps the newest backups and the last of each month', () => {
  const db = TreeDatabase.open(join(dir, 'tree.db'))
  const backups = join(dir, 'backups')
  for (const day of [1, 2, 3]) createBackup(db, backups, new Date(2020, 0, day))
  for (let i = 0; i < KEEP_NEWEST; i++) createBackup(db, backups, new Date(2021, 0, 1, 0, i))
  db.close()
  const names = listBackups(backups)
  expect(names).toHaveLength(KEEP_NEWEST + 1)
  expect(names.at(-1)).toContain('2020-01-03')
})

it('copies photos in, and leaves nothing behind if one file is refused', () => {
  const s = Storage.open(dir)
  const photo = join(dir, 'Wedding 1885.JPG')
  const program = join(dir, 'virus.exe')
  writeFileSync(photo, 'picture')
  writeFileSync(program, 'x')
  const [media] = importMedia([photo], s.mediaDir)
  rmSync(photo)
  expect(media).toMatchObject({ title: 'Wedding 1885', originalName: 'Wedding 1885.JPG', mimeType: 'image/jpeg' })
  expect(existsSync(mediaPath(s.mediaDir, media!.fileName))).toBe(true)
  writeFileSync(photo, 'picture')
  expect(() => importMedia([photo, program], s.mediaDir)).toThrow('virus.exe is not a supported')
  expect(readdirSync(s.mediaDir)).toEqual([media!.fileName])
  s.endSession()
})

it.each(['../tree.db', 'tree.db', '..\\tree.db', 'a.jpg', ''])('refuses the media name "%s"', (name) => {
  expect(() => mediaPath(dir, name)).toThrow('not a stored media file')
})
