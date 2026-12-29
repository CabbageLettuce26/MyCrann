import { create } from 'zustand'
import { applyEdit, diffTrees, newHistory, redoEdit, undoEdit, type History } from '../core/history/history'
import { emptyTree, type Tree } from '../core/model/types'

const RETRY_MS = 5000

interface TreeState {
  status: 'loading' | 'ready' | 'failed'
  history: History
  saveState: 'saved' | 'saving' | 'error'
  error: string | null
  dataDir: string
  backups: string[]
  notice: string | null
  /** Short message after something is removed, offering Undo. */
  toast: string | null
  settings: Record<string, unknown>
  load(): Promise<void>
  /** Runs an undoable edit and saves it. Shows the reason if the edit is not allowed. */
  edit(label: string, change: (tree: Tree) => void): boolean
  /** The same, then offers Undo. For edits that remove something. */
  editWithToast(label: string, change: (tree: Tree) => void): boolean
  undo(): void
  redo(): void
  setSetting(key: string, value: unknown): void
  dismiss(): void
}

export const useTree = create<TreeState>((set, get) => {
  const change = (history: History) => {
    set({ history, toast: null, error: null })
    void saveNow()
  }
  return {
    status: 'loading',
    history: newHistory(emptyTree()),
    saveState: 'saved',
    error: null,
    dataDir: '',
    backups: [],
    notice: null,
    toast: null,
    settings: {},

    async load() {
      try {
        const { tree, ...rest } = await window.desktop.load()
        savedTree = tree
        set({ ...rest, history: newHistory(tree), status: 'ready' })
      } catch (error) {
        set({ status: 'failed', error: messageOf(error) })
      }
    },
    edit(label, edit) {
      try {
        change(applyEdit(get().history, label, edit))
        return true
      } catch (error) {
        set({ error: messageOf(error) })
        return false
      }
    },
    editWithToast(label, edit) {
      const done = get().edit(label, edit)
      if (done) set({ toast: label })
      return done
    },
    undo: () => change(undoEdit(get().history)),
    redo: () => change(redoEdit(get().history)),
    setSetting(key, value) {
      set({ settings: { ...get().settings, [key]: value } })
      window.desktop.saveSetting(key, value).catch((error) => set({ error: messageOf(error) }))
    },
    dismiss: () => set({ error: null, notice: null, toast: null })
  }
})

/** What the database holds. Saving means writing the difference from this. */
let savedTree: Tree = emptyTree()
let running: Promise<boolean> | null = null
let retry: ReturnType<typeof setTimeout> | undefined

/** Writes everything outstanding. Returns whether the database is now up to date. */
export function saveNow(): Promise<boolean> {
  running ??= writeChanges().finally(() => {
    running = null
  })
  return running
}

async function writeChanges(): Promise<boolean> {
  clearTimeout(retry)
  try {
    // Edits made while a write is in progress are picked up by the next loop.
    while (savedTree !== useTree.getState().history.tree) {
      const target = useTree.getState().history.tree
      const changes = diffTrees(savedTree, target)
      if (changes.length > 0) {
        useTree.setState({ saveState: 'saving' })
        await window.desktop.save(changes)
      }
      savedTree = target
    }
    useTree.setState({ saveState: 'saved' })
    return true
  } catch (error) {
    useTree.setState({ saveState: 'error', error: `Not saved yet: ${messageOf(error)}` })
    retry = setTimeout(() => void saveNow(), RETRY_MS)
    return false
  }
}

export function messageOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  return text.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
}
