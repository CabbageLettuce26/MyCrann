import type { Media, RecordChange, Tree } from './model/types'

export interface LoadedTree {
  tree: Tree
  settings: Record<string, unknown>
  dataDir: string
  /** File names, newest first. */
  backups: string[]
  /** Something the user must be told, such as a recovery from backup. */
  notice: string | null
}

/** 'stay' keeps the app open, because the user has an unfinished form. */
export type CloseAnswer = 'saved' | 'failed' | 'stay'

/** What is in a file, shown before anything is changed. */
export interface ImportPreview {
  kind: 'gedcom' | 'backup'
  fileName: string
  /** When a backup was made. Empty for GEDCOM files. */
  created: string
  treeName: string
  people: number
  families: number
  sources: number
  media: number
  /** Problems the user should know about. */
  notes: string[]
}

export interface ImportResult {
  tree: Tree
  notDuplicates: string[]
  notes: string[]
}

export interface ExportResult {
  path: string
  /** Photos and documents whose file is missing. */
  leftOut: string[]
}

export interface GedcomChoices {
  hideLiving: boolean
  photos: boolean
}

export interface PaperChoice {
  /** A standard paper name, or null for a custom size. */
  name: string | null
  /** In millimetres, the way round it will be printed. */
  width: number
  height: number
}

/** What the window may ask the main process to do. */
export interface DesktopApi {
  load(): Promise<LoadedTree>
  save(changes: RecordChange[]): Promise<void>
  saveSetting(key: string, value: unknown): Promise<void>
  openDataFolder(): Promise<void>
  /** Reads a backup or GEDCOM file, picked by the user unless it is an automatic backup. Null if they cancel. */
  openImport(automaticBackup?: string): Promise<ImportPreview | null>
  /** Copies in the photos of the file just opened and returns its tree. */
  acceptImport(): Promise<ImportResult>
  /** Both ask where to save. Null if the user cancels. */
  exportBackup(): Promise<ExportResult | null>
  exportGedcom(choices: GedcomChoices): Promise<ExportResult | null>
  /** These ask where to save. Null if the user cancels. */
  savePdf(name: string, html: string): Promise<string | null>
  saveFile(name: string, extension: 'png' | 'jpg' | 'svg', data: Uint8Array | string): Promise<string | null>
  /** Opens the print window of Windows. False if the user cancels. */
  print(html: string, paper: PaperChoice): Promise<boolean>
  /** Writes the website for sharing into the data folder. Nothing is sent anywhere. */
  saveShare(token: string, packed: string): Promise<void>
  openShare(what: 'page' | 'folder'): Promise<void>
  deleteShare(): Promise<void>
  /** Lets the user pick files and stores copies. Empty if they cancel. */
  addMediaFiles(): Promise<Media[]>
  openMedia(fileName: string): Promise<void>
  /** Opens a web page in the normal browser. */
  openLink(url: string): Promise<void>
  /** The handler finishes saving, then says whether the app can close. */
  onClosing(handler: () => Promise<CloseAnswer>): void
}
