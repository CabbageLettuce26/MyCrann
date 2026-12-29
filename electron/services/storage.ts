import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { RecordChange, Tree } from '../../src/core/model/types'
import type { LoadedTree } from '../../src/core/api'
import { backupTime } from '../../src/core/backupName'
import { DamagedDatabaseError, TreeDatabase } from '../db/database'
import { createBackup, listBackups, timestamp } from './backup'

/** The data folder: the database, its backups and the media files. */
export class Storage {
  readonly backupDir: string
  readonly mediaDir: string
  private changedSinceBackup = false

  private constructor(
    readonly dir: string,
    private readonly db: TreeDatabase,
    private readonly notice: string | null
  ) {
    this.backupDir = join(dir, 'backups')
    this.mediaDir = join(dir, 'media')
  }

  static open(dir: string): Storage {
    mkdirSync(join(dir, 'media'), { recursive: true })
    const { db, notice } = openOrRecover(dir)
    return new Storage(dir, db, notice)
  }

  load(): LoadedTree {
    return {
      tree: this.db.loadTree(),
      settings: this.db.loadSettings(),
      dataDir: this.dir,
      backups: listBackups(this.backupDir),
      notice: this.notice
    }
  }

  save(changes: RecordChange[]): void {
    this.db.save(changes)
    this.changedSinceBackup = true
  }

  loadSettings(): Record<string, unknown> {
    return this.db.loadSettings()
  }

  saveSetting(key: string, value: unknown): void {
    this.db.saveSetting(key, value)
  }

  /** Run when the app opens. */
  startSession(): void {
    this.backUpNow()
  }

  /** Also run before the whole tree is replaced. */
  backUpNow(): void {
    if (!this.db.isEmpty()) createBackup(this.db, this.backupDir)
  }

  /** Reads an automatic backup without changing anything. */
  readBackup(name: string): { tree: Tree; settings: Record<string, unknown>; created: string } {
    if (!listBackups(this.backupDir).includes(name)) throw new Error('That backup is no longer there.')
    return { ...TreeDatabase.read(join(this.backupDir, name)), created: backupTime(name) }
  }

  /** Run when the app closes, so the newest backup includes this session's work. */
  endSession(): void {
    try {
      if (this.changedSinceBackup) createBackup(this.db, this.backupDir)
    } finally {
      this.db.close()
    }
  }
}

function openOrRecover(dir: string): { db: TreeDatabase; notice: string | null } {
  const path = join(dir, 'tree.db')
  const backupDir = join(dir, 'backups')
  let problem = 'Your tree file was missing'

  if (existsSync(path)) {
    try {
      return { db: TreeDatabase.open(path), notice: null }
    } catch (error) {
      if (!(error instanceof DamagedDatabaseError)) throw error
      problem = 'Your tree file was damaged'
      // Keep the damaged file: something may still be recoverable from it.
      const aside = join(dir, `tree-damaged-${timestamp(new Date())}.db`)
      renameSync(path, aside)
      if (existsSync(`${path}-journal`)) renameSync(`${path}-journal`, `${aside}-journal`)
    }
  }

  const backups = listBackups(backupDir)
  for (const name of backups) {
    try {
      TreeDatabase.check(join(backupDir, name))
    } catch (error) {
      if (error instanceof DamagedDatabaseError) continue
      throw error
    }
    // A leftover journal from the old file must never be applied to the restored one.
    rmSync(`${path}-journal`, { force: true })
    copyFileSync(join(backupDir, name), path)
    return {
      db: TreeDatabase.open(path),
      notice: `${problem}, so it was restored from the backup ${name}.`
    }
  }

  const isNew = problem.endsWith('missing') && backups.length === 0
  return {
    db: TreeDatabase.open(path),
    notice: isNew ? null : `${problem} and no working backup was found, so this tree is empty.`
  }
}
