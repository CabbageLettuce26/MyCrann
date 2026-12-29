import { readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  BrowserWindow,
  Menu,
  app,
  dialog,
  ipcMain,
  nativeTheme,
  net,
  protocol,
  shell,
  type Rectangle
} from 'electron'
import type { CloseAnswer, GedcomChoices, PaperChoice } from '../src/core/api'
import { isToken } from '../src/core/share/link'
import type { RecordChange } from '../src/core/model/types'
import { writeSafely } from './services/archive'
import { DOCUMENT_TYPES, IMAGE_TYPES, importMedia, mediaPath } from './services/media'
import { printPages, toPdf } from './services/printing'
import { deleteSite, writeSite } from './services/share'
import { Storage } from './services/storage'
import { openAutomatic, openFile, safeName, saveArchive, saveGedcom, type Pending } from './services/transfer'

const CLOSE_TIMEOUT_MS = 10_000

let storage: Storage | null = null
let window: BrowserWindow | null = null

// Stored photos are shown through media://file/<name>, so the window needs no file access.
protocol.registerSchemesAsPrivileged([
  { scheme: 'media', privileges: { standard: true, secure: true, stream: true, corsEnabled: true } }
])

// Two copies of the app must never write to the same tree.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.whenReady().then(start).catch(fail)
}

function start(): void {
  // Tests set MYCRANN_DATA_DIR so they never touch the real tree.
  const dir = process.env.MYCRANN_DATA_DIR ?? join(app.getPath('documents'), 'MyCrann')
  storage = Storage.open(dir)
  try {
    storage.startSession()
  } catch (error) {
    dialog.showErrorBox('Backup failed', `Your tree is safe, but no backup was made.\n\n${error}`)
  }
  registerHandlers(storage)
  applyTheme(storage.loadSettings().theme)
  Menu.setApplicationMenu(null)
  createWindow(storage)
}

/** Also sets the title bar and the window's own light or dark styles. */
function applyTheme(theme: unknown): void {
  nativeTheme.themeSource = theme === 'light' || theme === 'dark' ? theme : 'system'
}

function fail(error: unknown): void {
  dialog.showErrorBox('MyCrann could not open your tree', String(error))
  app.exit(1)
}

function registerHandlers(store: Storage): void {
  ipcMain.handle('tree:load', () => store.load())
  ipcMain.handle('tree:save', (_event, changes: RecordChange[]) => store.save(changes))
  ipcMain.handle('settings:save', (_event, key: string, value: unknown) => {
    store.saveSetting(key, value)
    if (key === 'theme') applyTheme(value)
  })
  ipcMain.handle('app:open-data-folder', () => openPath(store.dir))
  ipcMain.handle('app:open-link', async (_event, url: string) => {
    if (!/^https?:$/.test(new URL(url).protocol)) throw new Error('Only web links can be opened.')
    await shell.openExternal(url)
  })
  registerTransfers(store)
  registerSharing(join(store.dir, 'Shared website'))
  ipcMain.handle('media:add', async () => {
    const images = Object.keys(IMAGE_TYPES)
    const documents = Object.keys(DOCUMENT_TYPES)
    const { filePaths } = await dialog.showOpenDialog(window!, {
      title: 'Add photos or documents',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Photos and documents', extensions: [...images, ...documents] },
        { name: 'Photos', extensions: images },
        { name: 'Documents', extensions: documents }
      ]
    })
    return importMedia(filePaths, store.mediaDir)
  })
  ipcMain.handle('media:open', (_event, name: string) => openPath(mediaPath(store.mediaDir, name)))
  protocol.handle('media', async (request) => {
    try {
      const path = mediaPath(store.mediaDir, new URL(request.url).pathname.slice(1))
      const file = await net.fetch(pathToFileURL(path).href)
      const headers = new Headers(file.headers)
      // Lets the window copy photos into the charts it exports.
      headers.set('Access-Control-Allow-Origin', '*')
      return new Response(file.body, { status: file.status, headers })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
}

function registerSharing(folder: string): void {
  const template = join(import.meta.dirname, '../viewer/index.html')
  ipcMain.handle('share:save', async (_event, token: string, packed: string) => void (await writeSite(folder, template, token, packed)))
  ipcMain.handle('share:delete', () => deleteSite(folder))
  ipcMain.handle('share:open', async (_event, what: 'page' | 'folder') => {
    const token = (await readdir(folder).catch(() => [])).find(isToken)
    if (!token) throw new Error('The shared copy is not there. Make it again.')
    if (what === 'folder') shell.showItemInFolder(folder)
    else await openPath(join(folder, token, 'index.html'))
  })
}

function registerTransfers(store: Storage): void {
  let pending: Pending | null = null
  ipcMain.handle('import:open', async (_event, automaticBackup?: string) => {
    pending = null
    if (automaticBackup) {
      pending = openAutomatic(automaticBackup, store)
    } else {
      const { filePaths } = await dialog.showOpenDialog(window!, {
        title: 'Open a backup or GEDCOM file',
        properties: ['openFile'],
        filters: [{ name: 'Family trees', extensions: ['json', 'ged'] }]
      })
      if (!filePaths[0]) return null
      pending = await openFile(filePaths[0], store)
    }
    return pending.preview
  })
  ipcMain.handle('import:accept', async () => {
    if (!pending) throw new Error('Open the file again first.')
    const result = await pending.accept()
    pending = null
    return result
  })

  const askWhere = async (extension: string, kind: string, wanted?: string) => {
    const now = new Date()
    const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
    const name = safeName(wanted ?? store.load().tree.info.tree.name) || 'MyCrann'
    const { filePath } = await dialog.showSaveDialog(window!, {
      title: `Save ${kind}`,
      defaultPath: join(app.getPath('documents'), `${name}${wanted ? '' : ` ${day}`}.${extension}`),
      filters: [{ name: kind, extensions: [extension] }]
    })
    if (!filePath) return null
    return filePath.toLowerCase().endsWith(`.${extension}`) ? filePath : `${filePath}.${extension}`
  }
  ipcMain.handle('export:backup', async () => {
    const path = await askWhere('json', 'MyCrann backup')
    return path && saveArchive(path, store)
  })
  const saveTo = async (path: string | null, make: () => Promise<Uint8Array | string>) => {
    if (!path) return null
    const data = await make()
    await writeSafely(path, (partial) => writeFile(partial, data))
    return path
  }
  ipcMain.handle('export:pdf', async (_event, name: string, html: string) => saveTo(await askWhere('pdf', 'PDF', name), () => toPdf(html)))
  ipcMain.handle('export:file', async (_event, name: string, extension: string, data: Uint8Array | string) => {
    const kind = { png: 'PNG picture', jpg: 'JPEG picture', svg: 'SVG drawing' }[extension]
    if (!kind) throw new Error('That kind of file cannot be saved.')
    return saveTo(await askWhere(extension, kind, name), async () => data)
  })
  ipcMain.handle('export:print', (_event, html: string, paper: PaperChoice) => printPages(html, paper))
  ipcMain.handle('export:gedcom', async (_event, choices: GedcomChoices) => {
    const path = await askWhere('ged', 'GEDCOM file')
    return path && saveGedcom(path, store, choices, app.getVersion())
  })
}

async function openPath(path: string): Promise<void> {
  const problem = await shell.openPath(path)
  if (problem) throw new Error(problem)
}

function createWindow(store: Storage): void {
  const saved = store.loadSettings().window as { bounds: Rectangle; maximized: boolean } | undefined
  const win = new BrowserWindow({
    width: saved?.bounds.width ?? 1280,
    height: saved?.bounds.height ?? 820,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'MyCrann',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#171614' : '#f4f3f0',
    webPreferences: { preload: join(import.meta.dirname, '../preload/preload.cjs'), sandbox: true }
  })
  window = win
  if (saved?.maximized) win.maximize()
  win.once('ready-to-show', () => win.show())

  // The window only ever shows the app itself.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event) => event.preventDefault())

  let canClose = false
  let closing = false
  win.on('close', async (event) => {
    if (canClose) return
    event.preventDefault()
    if (closing) return
    closing = true
    const answer = await finishSaving(win)
    if (answer === 'stay' || (answer === 'failed' && !(await confirmLosingChanges(win)))) {
      closing = false
      return
    }
    try {
      store.saveSetting('window', { bounds: win.getNormalBounds(), maximized: win.isMaximized() })
    } catch (error) {
      console.error('Could not save the window size', error)
    }
    canClose = true
    win.close()
  })

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
  }
}

/** Asks the window to write anything still waiting. */
function finishSaving(win: BrowserWindow): Promise<CloseAnswer> {
  if (win.webContents.isCrashed()) return Promise.resolve('saved')
  return new Promise((resolve) => {
    const done = (_event: unknown, answer: CloseAnswer) => {
      clearTimeout(timer)
      resolve(answer)
    }
    const timer = setTimeout(() => {
      ipcMain.removeListener('app:closing-done', done)
      resolve('failed')
    }, CLOSE_TIMEOUT_MS)
    ipcMain.once('app:closing-done', done)
    win.webContents.send('app:closing')
  })
}

async function confirmLosingChanges(win: BrowserWindow): Promise<boolean> {
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    message: 'Your latest changes could not be saved.',
    detail: 'If you close now, those changes will be lost.',
    buttons: ['Keep MyCrann open', 'Close anyway'],
    defaultId: 0,
    cancelId: 0
  })
  return response === 1
}

app.on('window-all-closed', () => app.quit())

app.on('will-quit', () => {
  try {
    storage?.endSession()
  } catch (error) {
    dialog.showErrorBox('Backup failed', `Your tree is saved, but no backup was made.\n\n${error}`)
  }
})
