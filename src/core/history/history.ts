import { produce } from 'immer'
import { TABLES, type RecordChange, type Tree } from '../model/types'

/**
 * Undo and redo. Trees are never changed in place, so keeping the tree from
 * before and after each edit is cheap: unchanged records are shared.
 */

interface Step {
  label: string
  before: Tree
  after: Tree
}

export interface History {
  tree: Tree
  undo: Step[]
  redo: Step[]
}

export const MAX_STEPS = 500

export const newHistory = (tree: Tree): History => ({ tree, undo: [], redo: [] })

/** Runs an edit as one undoable step. If it throws, nothing changes. */
export function applyEdit(history: History, label: string, edit: (draft: Tree) => void): History {
  const after = produce(history.tree, (draft) => {
    edit(draft as Tree)
  })
  if (after === history.tree) return history
  const step = { label, before: history.tree, after }
  return { tree: after, undo: [...history.undo, step].slice(-MAX_STEPS), redo: [] }
}

export function undoEdit(history: History): History {
  const step = history.undo.at(-1)
  if (!step) return history
  return { tree: step.before, undo: history.undo.slice(0, -1), redo: [...history.redo, step] }
}

export function redoEdit(history: History): History {
  const step = history.redo.at(-1)
  if (!step) return history
  return { tree: step.after, undo: [...history.undo, step], redo: history.redo.slice(0, -1) }
}

/** The records that must be written to turn one saved tree into another. */
export function diffTrees(before: Tree, after: Tree): RecordChange[] {
  const changes: RecordChange[] = []
  for (const table of TABLES) {
    const old = before[table] as Record<string, unknown>
    const now = after[table] as Record<string, unknown>
    if (old === now) continue
    for (const id of Object.keys(now)) {
      if (old[id] !== now[id]) changes.push({ table, id, kind: 'put', data: now[id] })
    }
    for (const id of Object.keys(old)) {
      if (!(id in now)) changes.push({ table, id, kind: 'delete' })
    }
  }
  return changes
}
