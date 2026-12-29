import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { readTree } from '../../src/core/model/check'
import type { Tree } from '../../src/core/model/types'
import { mediaPath } from './media'

/**
 * A full backup: one JSON file holding the tree and every photo. Each photo has
 * a line to itself, so a large backup never has to fit in memory at once.
 */
const FORMAT = 1
/** The most that fits on a line. */
const MAX_FILE_BYTES = 300_000_000

export interface Archive {
  created: string
  tree: Tree
  notDuplicates: string[]
  fileCount: number
}

const hashOf = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

/** Returns the names of any photos that could not be included. */
export async function writeArchive(path: string, tree: Tree, notDuplicates: string[], mediaDir: string, now = new Date()): Promise<string[]> {
  const leftOut: string[] = []
  const names: string[] = []
  for (const media of Object.values(tree.media)) {
    const size = await stat(mediaPath(mediaDir, media.fileName)).then((s) => s.size, () => Infinity)
    if (size <= MAX_FILE_BYTES) names.push(media.fileName)
    else leftOut.push(media.title || media.originalName)
  }
  await writeSafely(path, async (partial) => {
    const file = await open(partial, 'w')
    try {
      const header = JSON.stringify({ app: 'MyCrann', format: FORMAT, created: now.toISOString(), fileCount: names.length })
      await file.write(`${header.slice(0, -1)},\n"tree":${JSON.stringify(tree)},\n"notDuplicates":${JSON.stringify(notDuplicates)},\n"files":[\n`)
      for (const [i, name] of names.entries()) {
        const bytes = await readFile(mediaPath(mediaDir, name))
        const entry = JSON.stringify({ name, sha256: hashOf(bytes), data: bytes.toString('base64') })
        await file.write(`${entry}${i < names.length - 1 ? ',' : ''}\n`)
      }
      await file.write(']}\n')
      await file.sync()
    } finally {
      await file.close()
    }
    // A backup only counts once it has been read back.
    await readArchive(partial)
  })
  return leftOut
}

/** Reads and checks a whole backup, handing over each photo in turn. */
export async function readArchive(path: string, onFile?: (name: string, bytes: Buffer) => Promise<void>): Promise<Archive> {
  const lines = createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity })
  let archive: Archive | null = null
  let raw: Record<string, unknown> = {}
  let files = 0
  let step: 'header' | 'tree' | 'files' | 'end' = 'header'
  try {
    for await (const line of lines) {
      if (step === 'header') {
        raw = part(line)
        if (raw.app !== 'MyCrann') throw new NotABackup()
        if (Number(raw.format) > FORMAT) throw new Error('This backup was made by a newer version of MyCrann. Please update the app.')
        step = 'tree'
      } else if (step === 'tree') {
        if (line !== '"files":[') {
          raw = { ...raw, ...part(line) }
          continue
        }
        const ignored = Array.isArray(raw.notDuplicates) ? raw.notDuplicates.filter((k) => typeof k === 'string') : []
        archive = { created: String(raw.created ?? ''), tree: readTree(raw.tree), notDuplicates: ignored, fileCount: Number(raw.fileCount) }
        step = 'files'
      } else if (step === 'files') {
        if (line === ']}') {
          step = 'end'
          continue
        }
        const { name, sha256, data } = JSON.parse(line.replace(/,$/, '')) as Record<string, unknown>
        const bytes = Buffer.from(String(data), 'base64')
        if (hashOf(bytes) !== sha256) throw new Error('A photo in this backup is damaged.')
        files++
        await onFile?.(String(name), bytes)
      }
    }
  } catch (error) {
    if (error instanceof NotABackup || !(error instanceof SyntaxError)) throw error
    throw step === 'header' ? new NotABackup() : new Error('This backup is damaged.')
  } finally {
    lines.close()
  }
  if (step === 'header') throw new NotABackup()
  if (!archive || step !== 'end' || files !== archive.fileCount) throw new Error('This backup is incomplete. The end of it is missing.')
  return archive
}

class NotABackup extends Error {
  constructor() {
    super('This is not a MyCrann backup.')
  }
}

const part = (line: string) => JSON.parse(line.startsWith('{') ? `${line.replace(/,$/, '')}}` : `{${line.replace(/,$/, '')}}`) as Record<string, unknown>

/** Writes to a temporary name first, so a failure never damages a file already there. */
export async function writeSafely(path: string, write: (partial: string) => Promise<void>): Promise<void> {
  const partial = `${path}.partial`
  try {
    await write(partial)
    await rename(partial, path)
  } catch (error) {
    await rm(partial, { force: true })
    throw error
  }
}

/** Puts a photo from a backup in place, unless an identical one is already there. */
export async function restoreFile(mediaDir: string, name: string, bytes: Buffer): Promise<void> {
  const path = mediaPath(mediaDir, name)
  const existing = await readFile(path).catch(() => null)
  if (existing && hashOf(existing) === hashOf(bytes)) return
  await writeSafely(path, (partial) => writeFile(partial, bytes))
}
