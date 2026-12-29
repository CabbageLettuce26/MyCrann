import { mkdir, readFile, readdir, rm, rmdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isToken } from '../../src/core/share/link'
import { writeSafely } from './archive'

const PLACE = 'TREE_GOES_HERE'

/** What someone sees if they find the site without the rest of the link. */
const FRONT = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>Nothing here</title></head><body><p>There is nothing to see here.</p></body></html>\n`

/** Understood by Netlify and Cloudflare Pages: stay out of search engines. */
const HEADERS = `/*
  X-Robots-Tag: noindex, nofollow
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
`

/** Writes a small website, with the tree in a folder nobody could guess. Returns the tree's page. */
export async function writeSite(folder: string, templatePath: string, token: string, packed: string): Promise<string> {
  if (!isToken(token)) throw new Error('The secret part of the link is not valid.')
  JSON.parse(packed)
  const template = await readFile(templatePath, 'utf8')
  if (!template.includes(PLACE)) throw new Error('Part of MyCrann is missing. Install it again.')
  await mkdir(join(folder, token), { recursive: true })
  const page = join(folder, token, 'index.html')
  // "<" could end the script early. JSON allows it to be written this way instead.
  const html = template.replace(PLACE, () => packed.replaceAll('<', '\\u003c'))
  await writeSafely(page, (partial) => writeFile(partial, html))
  await writeFile(join(folder, 'index.html'), FRONT)
  await writeFile(join(folder, '_headers'), HEADERS)
  // Earlier links must not be uploaded again.
  for (const name of await readdir(folder)) {
    if (isToken(name) && name !== token) await rm(join(folder, name), { recursive: true, force: true })
  }
  return page
}

/** Removes only what writeSite makes, in case the user keeps something else there. */
export async function deleteSite(folder: string): Promise<void> {
  const names = await readdir(folder).catch(() => [])
  for (const name of names) {
    if (isToken(name) || name === 'index.html' || name === '_headers') await rm(join(folder, name), { recursive: true, force: true })
  }
  await rmdir(folder).catch(() => undefined)
}
