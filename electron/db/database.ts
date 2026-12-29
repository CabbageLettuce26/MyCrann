import { DatabaseSync } from 'node:sqlite'
import { TABLES, emptyTree, type RecordChange, type TableName, type Tree } from '../../src/core/model/types'

export const SCHEMA_VERSION = 1

/** The file is damaged, as opposed to locked, unreadable or from a newer version. */
export class DamagedDatabaseError extends Error {}

const SQLITE_CORRUPT = 11
const SQLITE_NOTADB = 26

export class TreeDatabase {
  private constructor(private readonly db: DatabaseSync) {}

  /** Opens the file, creating it if needed, and checks it is healthy. */
  static open(path: string): TreeDatabase {
    let db: DatabaseSync | undefined
    try {
      db = new DatabaseSync(path, { timeout: 5000 })
      // A plain rollback journal is safer than WAL if Documents is synced by OneDrive.
      db.exec('PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL;')
      assertHealthy(db)
      migrate(db)
      return new TreeDatabase(db)
    } catch (error) {
      db?.close()
      throw asDamaged(error)
    }
  }

  /** Checks a file without changing it. */
  static check(path: string): void {
    let db: DatabaseSync | undefined
    try {
      db = new DatabaseSync(path, { readOnly: true })
      assertHealthy(db)
    } catch (error) {
      throw asDamaged(error)
    } finally {
      db?.close()
    }
  }

  /** Reads everything in a file without changing it. */
  static read(path: string): { tree: Tree; settings: Record<string, unknown> } {
    let db: DatabaseSync | undefined
    try {
      db = new DatabaseSync(path, { readOnly: true })
      assertHealthy(db)
      const reader = new TreeDatabase(db)
      return { tree: reader.loadTree(), settings: reader.loadSettings() }
    } finally {
      db?.close()
    }
  }

  loadTree(): Tree {
    const tree = emptyTree()
    for (const table of TABLES) {
      const records = tree[table] as Record<string, unknown>
      for (const row of this.db.prepare(`SELECT id, data FROM ${table}`).all()) {
        records[row.id as string] = JSON.parse(row.data as string)
      }
    }
    return tree
  }

  /** Writes every change, or none of them. */
  save(changes: RecordChange[]): void {
    changes.forEach(assertValidChange)
    this.db.exec('BEGIN IMMEDIATE')
    try {
      for (const change of changes) {
        if (change.kind === 'delete') {
          this.db.prepare(`DELETE FROM ${change.table} WHERE id = ?`).run(change.id)
        } else {
          this.db
            .prepare(
              `INSERT INTO ${change.table} (id, data) VALUES (?, ?)
               ON CONFLICT (id) DO UPDATE SET data = excluded.data`
            )
            .run(change.id, JSON.stringify(change.data))
        }
      }
      this.db.exec('COMMIT')
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      throw error
    }
  }

  isEmpty(): boolean {
    return TABLES.every((table) => !this.db.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get())
  }

  loadSettings(): Record<string, unknown> {
    const rows = this.db.prepare('SELECT key, value FROM settings').all()
    return Object.fromEntries(rows.map((r) => [r.key as string, JSON.parse(r.value as string)]))
  }

  saveSetting(key: string, value: unknown): void {
    this.db
      .prepare(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value`
      )
      .run(key, JSON.stringify(value))
  }

  /** Writes a complete, consistent copy to a new file. */
  copyTo(path: string): void {
    this.db.prepare('VACUUM INTO ?').run(path)
  }

  close(): void {
    if (this.db.isOpen) this.db.close()
  }
}

function migrate(db: DatabaseSync): void {
  const version = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0)
  if (version > SCHEMA_VERSION) {
    throw new Error('This tree was saved by a newer version of MyCrann. Please update the app.')
  }
  if (version === SCHEMA_VERSION) return
  const tables = TABLES.map(
    (table) => `CREATE TABLE ${table} (id TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT;`
  ).join('\n')
  db.exec(`
    BEGIN;
    ${tables}
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    PRAGMA user_version = ${SCHEMA_VERSION};
    COMMIT;
  `)
}

function assertHealthy(db: DatabaseSync): void {
  const result = db.prepare('PRAGMA quick_check(1)').get()?.quick_check
  if (result !== 'ok') throw new DamagedDatabaseError(String(result))
}

function asDamaged(error: unknown): unknown {
  const code = (error as { errcode?: number }).errcode
  // The low byte is the main code; the rest is extra detail.
  const damaged = code !== undefined && [SQLITE_CORRUPT, SQLITE_NOTADB].includes(code & 0xff)
  return damaged ? new DamagedDatabaseError((error as Error).message) : error
}

function assertValidChange(change: RecordChange): void {
  const valid =
    TABLES.includes(change.table as TableName) &&
    typeof change.id === 'string' &&
    change.id !== '' &&
    (change.kind === 'delete' ||
      (change.kind === 'put' && (change.data as { id?: unknown } | null)?.id === change.id))
  if (!valid) throw new Error('Refused to save an invalid record.')
}
