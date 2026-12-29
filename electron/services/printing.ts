import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BrowserWindow } from 'electron'
import type { PaperChoice } from '../../src/core/api'

/** Opens the pages in a window nobody sees, which can only show them. */
async function withPages<T>(html: string, job: (window: BrowserWindow) => Promise<T>): Promise<T> {
  // A file, because a long page cannot be opened as an address.
  const folder = await mkdtemp(join(tmpdir(), 'mycrann-print-'))
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
  try {
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    const path = join(folder, 'pages.html')
    await writeFile(path, html)
    await window.loadFile(path)
    return await job(window)
  } finally {
    window.destroy()
    await rm(folder, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined)
  }
}

/** The size of each page is set inside the pages themselves. */
export const toPdf = (html: string): Promise<Buffer> =>
  withPages(html, (window) => window.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true }))

/** Opens the Windows print dialog. Returns false if the user cancels. */
export const printPages = (html: string, { name, width, height }: PaperChoice): Promise<boolean> =>
  withPages(html, (window) => {
    const landscape = width > height
    // Sizes are given upright and in thousandths of a millimetre.
    const [short, long] = [Math.min(width, height), Math.max(width, height)].map((mm) => Math.round(mm * 1000)) as [number, number]
    const pageSize = name ? (name as 'A4') : { width: short, height: long }
    return new Promise((resolve, reject) => {
      window.webContents.print({ silent: false, printBackground: true, landscape, pageSize, margins: { marginType: 'none' } }, (done, reason) => {
        if (done) resolve(true)
        else if (/cancel/i.test(reason)) resolve(false)
        else reject(new Error(`Windows could not print this. ${reason}`))
      })
    })
  })
