import { randomUUID } from 'node:crypto'
import { copyFileSync, renameSync, rmSync } from 'node:fs'
import { basename, extname, join, parse } from 'node:path'
import type { Media } from '../../src/core/model/types'

/** Pictures the app can show, then other files it can only store and open. */
export const IMAGE_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  avif: 'image/avif'
}
export const DOCUMENT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  tif: 'application/x-tiff',
  tiff: 'application/x-tiff',
  heic: 'application/x-heic',
  txt: 'text/plain',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
}
const TYPES = { ...IMAGE_TYPES, ...DOCUMENT_TYPES }

/** Whether this kind of file can be stored. */
export const isSupported = (path: string): boolean => Object.hasOwn(TYPES, extname(path).slice(1).toLowerCase())

/** Copies files into the media folder, so the originals can be moved or deleted safely. */
export function importMedia(paths: string[], mediaDir: string): Media[] {
  const copied: string[] = []
  try {
    return paths.map((path) => {
      const extension = extname(path).slice(1).toLowerCase()
      const mimeType = TYPES[extension]
      if (!mimeType) throw new Error(`${basename(path)} is not a supported file type.`)
      const id = randomUUID()
      const fileName = `${id}.${extension}`
      const target = join(mediaDir, fileName)
      copied.push(target, `${target}.partial`)
      copyFileSync(path, `${target}.partial`)
      renameSync(`${target}.partial`, target)
      return { id, fileName, originalName: basename(path), mimeType, title: parse(path).name, date: '', notes: '' }
    })
  } catch (error) {
    copied.forEach((path) => rmSync(path, { force: true }))
    throw error
  }
}

/** Full path of a stored file. Refuses any name this app did not make. */
export function mediaPath(mediaDir: string, fileName: string): string {
  const match = /^[0-9a-f-]{36}\.([a-z]+)$/.exec(fileName)
  if (!match || !Object.hasOwn(TYPES, match[1]!)) throw new Error('That is not a stored media file.')
  return join(mediaDir, fileName)
}
