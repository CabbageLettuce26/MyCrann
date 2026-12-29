import { existsSync, statSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, parse, resolve } from 'node:path'
import type { ExportResult, ImportPreview, ImportResult } from '../../src/core/api'
import { readGedcom } from '../../src/core/gedcom/read'
import { writeGedcom } from '../../src/core/gedcom/write'
import { repairLinks } from '../../src/core/model/check'
import type { Id, Tree } from '../../src/core/model/types'
import { hideLiving } from '../../src/core/privacy'
import { readArchive, restoreFile, writeArchive, writeSafely } from './archive'
import { importMedia, isSupported, mediaPath } from './media'
import type { Storage } from './storage'

/** A file that has been read and checked, waiting for the user to say yes. */
export interface Pending {
  preview: ImportPreview
  /** Copies the photos in. The window then puts the tree in place. */
  accept(): Promise<ImportResult>
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

function countsOf(tree: Tree) {
  return {
    treeName: tree.info.tree.name,
    people: Object.keys(tree.persons).length,
    families: Object.keys(tree.unions).length,
    sources: Object.keys(tree.sources).length,
    media: Object.keys(tree.media).length
  }
}

export async function openFile(path: string, store: Storage): Promise<Pending> {
  return extname(path).toLowerCase() === '.json' ? openArchive(path, store) : openGedcom(path, store)
}

async function openArchive(path: string, store: Storage): Promise<Pending> {
  const { tree, created, notDuplicates } = await readArchive(path)
  return {
    preview: { kind: 'backup', fileName: basename(path), created, notes: [], ...countsOf(tree) },
    async accept() {
      store.backUpNow()
      await readArchive(path, (name, bytes) => restoreFile(store.mediaDir, name, bytes))
      return { tree: keepStoredMedia(tree), notDuplicates, notes: missingFiles(tree, store.mediaDir) }
    }
  }
}

export function openAutomatic(name: string, store: Storage): Pending {
  const { tree, settings, created } = store.readBackup(name)
  const ignored = Array.isArray(settings.notDuplicates) ? (settings.notDuplicates as string[]) : []
  return {
    preview: { kind: 'backup', fileName: name, created, notes: missingFiles(tree, store.mediaDir), ...countsOf(tree) },
    async accept() {
      store.backUpNow()
      return { tree, notDuplicates: ignored, notes: [] }
    }
  }
}

/** Drops records whose file name this app could not have made. */
function keepStoredMedia(tree: Tree): Tree {
  for (const media of Object.values(tree.media)) {
    try {
      mediaPath('', media.fileName)
    } catch {
      delete tree.media[media.id]
    }
  }
  repairLinks(tree)
  return tree
}

function missingFiles(tree: Tree, mediaDir: string): string[] {
  const missing = Object.values(tree.media).filter((m) => !existsSync(join(mediaDir, m.fileName))).length
  return missing > 0 ? [`${plural(missing, 'photo or document is', 'photos or documents are')} missing from this backup.`] : []
}

async function openGedcom(path: string, store: Storage): Promise<Pending> {
  const { tree, files, notes } = readGedcom(await readFile(path))
  const found = new Map<Id, string>()
  const webOnly: string[] = []
  let missing = 0
  for (const { mediaId, path: written } of files) {
    const real = findFile(written, dirname(path))
    if (real) found.set(mediaId, real)
    else {
      if (/^https?:/i.test(written)) webOnly.push(mediaId)
      else missing++
      dropMedia(tree, mediaId, written)
    }
  }
  repairLinks(tree)
  if (missing > 0) notes.push(`${plural(missing, 'photo or document', 'photos or documents')} could not be found. Put them in the same folder as this file and open it again to include them.`)
  if (webOnly.length > 0) notes.push(`${plural(webOnly.length, 'picture is', 'pictures are')} only on the web, so the links were kept as sources.`)
  return {
    preview: { kind: 'gedcom', fileName: basename(path), created: '', notes, ...countsOf(tree) },
    async accept() {
      store.backUpNow()
      let failed = 0
      for (const [mediaId, source] of found) {
        try {
          const [copy] = importMedia([source], store.mediaDir)
          Object.assign(tree.media[mediaId]!, { fileName: copy!.fileName, mimeType: copy!.mimeType })
        } catch {
          failed++
          delete tree.media[mediaId]
        }
      }
      repairLinks(tree)
      return { tree, notDuplicates: [], notes: failed > 0 ? [`${plural(failed, 'file')} could not be copied.`] : [] }
    }
  }
}

/** Looks where the file says, then beside the GEDCOM file, as trees often come from another computer. */
function findFile(written: string, folder: string): string | null {
  // Never touches the web or another computer.
  if (/^[a-z]{2,}:/i.test(written) || /^[\\/]{2}/.test(written)) return null
  const local = written.replaceAll('\\', '/')
  const places = [isAbsolute(local) ? local : resolve(folder, local), join(folder, basename(local))]
  return places.find((p) => isSupported(p) && statSync(p, { throwIfNoEntry: false })?.isFile()) ?? null
}

/** A web picture is remembered as a source, so its address is not lost. */
function dropMedia(tree: Tree, mediaId: Id, written: string): void {
  const title = tree.media[mediaId]!.title
  delete tree.media[mediaId]
  if (!/^https?:/i.test(written)) return
  tree.sources[mediaId] = { id: mediaId, title: title || 'Web picture', url: written, notes: '' }
  for (const person of Object.values(tree.persons)) {
    if (person.mediaIds.includes(mediaId)) {
      person.citations.push({ id: crypto.randomUUID(), sourceId: mediaId, eventId: null, detail: '' })
    }
  }
}

export async function saveArchive(path: string, store: Storage): Promise<ExportResult> {
  const { tree, settings } = store.load()
  const leftOut = await writeArchive(path, tree, (settings.notDuplicates as string[] | undefined) ?? [], store.mediaDir)
  return { path, leftOut }
}

export async function saveGedcom(path: string, store: Storage, options: { hideLiving: boolean; photos: boolean }, version: string): Promise<ExportResult> {
  const all = store.load().tree
  const tree = options.hideLiving ? hideLiving(all) : all
  const leftOut: string[] = []
  const mediaPaths = new Map<Id, string>()

  if (options.photos && Object.keys(tree.media).length > 0) {
    // A new folder each time, so nothing already there is touched.
    const base = `${parse(path).name} media`
    let folder = base
    for (let n = 2; existsSync(join(dirname(path), folder)); n++) folder = `${base} ${n}`
    await mkdir(join(dirname(path), folder))
    const used = new Set<string>()
    for (const media of Object.values(tree.media)) {
      const { name, ext } = parse(media.fileName)
      const wanted = safeName(parse(media.originalName).name) || name
      let fileName = `${wanted}${ext}`
      for (let n = 2; used.has(fileName.toLowerCase()); n++) fileName = `${wanted} ${n}${ext}`
      try {
        await copyFile(mediaPath(store.mediaDir, media.fileName), join(dirname(path), folder, fileName))
        used.add(fileName.toLowerCase())
        mediaPaths.set(media.id, `${folder}/${fileName}`)
      } catch {
        leftOut.push(media.title || media.originalName)
      }
    }
  }
  const text = writeGedcom(tree, { version, now: new Date(), mediaPaths })
  await writeSafely(path, (partial) => writeFile(partial, text))
  return { path, leftOut }
}

/** Removes what Windows does not allow in a file name. */
export function safeName(name: string): string {
  const safe = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim().slice(0, 80).trim()
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(safe) ? `${safe}_` : safe
}
