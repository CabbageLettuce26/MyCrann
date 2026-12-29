import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopApi } from '../src/core/api'

const api: DesktopApi = {
  load: () => ipcRenderer.invoke('tree:load'),
  save: (changes) => ipcRenderer.invoke('tree:save', changes),
  saveSetting: (key, value) => ipcRenderer.invoke('settings:save', key, value),
  openDataFolder: () => ipcRenderer.invoke('app:open-data-folder'),
  openImport: (automaticBackup) => ipcRenderer.invoke('import:open', automaticBackup),
  acceptImport: () => ipcRenderer.invoke('import:accept'),
  exportBackup: () => ipcRenderer.invoke('export:backup'),
  exportGedcom: (choices) => ipcRenderer.invoke('export:gedcom', choices),
  savePdf: (name, html) => ipcRenderer.invoke('export:pdf', name, html),
  saveFile: (name, extension, data) => ipcRenderer.invoke('export:file', name, extension, data),
  print: (html, paper) => ipcRenderer.invoke('export:print', html, paper),
  saveShare: (token, packed) => ipcRenderer.invoke('share:save', token, packed),
  openShare: (what) => ipcRenderer.invoke('share:open', what),
  deleteShare: () => ipcRenderer.invoke('share:delete'),
  addMediaFiles: () => ipcRenderer.invoke('media:add'),
  openMedia: (fileName) => ipcRenderer.invoke('media:open', fileName),
  openLink: (url) => ipcRenderer.invoke('app:open-link', url),
  onClosing: (handler) => {
    ipcRenderer.on('app:closing', async () => {
      const answer = await handler().catch(() => 'failed')
      ipcRenderer.send('app:closing-done', answer)
    })
  }
}

contextBridge.exposeInMainWorld('desktop', api)
