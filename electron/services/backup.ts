import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { TreeDatabase } from '../db/database'

/** Always keep this many of the newest backups, plus the last one from every month. */
export const KEEP_NEWEST = 30

const BACKUP_NAME = /^mycrann-(\d{4}-\d{2})-\d{2}_\d{2}-\d{2}-\d{2}-\d{3}\.db$/

/** Newest first. */
export function listBackups(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => BACKUP_NAME.test(name))
    .sort()
    .reverse()
}

export function createBackup(db: TreeDatabase, dir: string, now = new Date()): string {
  mkdirSync(dir, { recursive: true })
  const name = `mycrann-${timestamp(now)}.db`
  const partial = join(dir, `${name}.partial`)
  rmSync(partial, { force: true })
  // Only a finished, checked copy gets a real backup name.
  db.copyTo(partial)
  TreeDatabase.check(partial)
  renameSync(partial, join(dir, name))
  pruneBackups(dir)
  return name
}

function pruneBackups(dir: string): void {
  const months = new Set<string>()
  listBackups(dir).forEach((name, index) => {
    const month = BACKUP_NAME.exec(name)![1]!
    const lastOfMonth = !months.has(month)
    months.add(month)
    if (index >= KEEP_NEWEST && !lastOfMonth) rmSync(join(dir, name), { force: true })
  })
}

export function timestamp(date: Date): string {
  const pad = (n: number, width = 2) => String(n).padStart(width, '0')
  const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
  const time = [
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
    pad(date.getMilliseconds(), 3)
  ].join('-')
  return `${day}_${time}`
}
