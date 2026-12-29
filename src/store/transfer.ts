import { create } from 'zustand'
import type { ExportResult, GedcomChoices, ImportPreview } from '../core/api'
import { fullName } from '../core/model/edits'
import { messageOf, saveNow, useTree } from './tree'
import { useUi } from './ui'

interface TransferState {
  /** What is happening now, shown on screen. */
  busy: string | null
  preview: ImportPreview | null
  /** The GEDCOM export form is open. */
  exporting: boolean
  open(automaticBackup?: string): Promise<void>
  cancel(): void
  accept(how: 'add' | 'replace'): Promise<void>
  saveBackup(): Promise<void>
  askGedcom(): void
  saveGedcom(choices: GedcomChoices): Promise<void>
}

export const useTransfer = create<TransferState>((set, get) => {
  /** Runs one job at a time, and shows what went wrong if it fails. */
  const run = async (busy: string, job: () => Promise<void>) => {
    if (get().busy) return
    set({ busy })
    useTree.getState().dismiss()
    try {
      await job()
    } catch (error) {
      useTree.setState({ error: messageOf(error) })
    } finally {
      set({ busy: null })
    }
  }
  /** Exports are made from what is saved, so everything must be saved first. */
  const exportWith = async (save: () => Promise<ExportResult | null>, onSaved?: () => void) => {
    if (!(await saveNow())) return
    const result = await save()
    if (!result) return
    onSaved?.()
    const { leftOut } = result
    const missing = leftOut.length > 0 ? ` These files are missing, so they were left out: ${leftOut.slice(0, 5).join(', ')}${leftOut.length > 5 ? ` and ${leftOut.length - 5} more` : ''}.` : ''
    useTree.setState({ notice: `Saved to ${result.path}.${missing}` })
  }

  return {
    busy: null,
    preview: null,
    exporting: false,
    open: (automaticBackup) =>
      run('Reading the file…', async () => set({ preview: await window.desktop.openImport(automaticBackup) })),
    cancel: () => set({ preview: null, exporting: false }),
    accept: (how) =>
      run('Bringing everything in…', async () => {
        const kind = get().preview?.kind
        if (!kind || !(await saveNow())) return
        const { tree, notDuplicates, notes } = await window.desktop.acceptImport()
        const { edit, setSetting } = useTree.getState()
        const done = edit(how === 'add' ? 'Add people from a file' : 'Replace the tree', (t) => {
          if (how === 'replace') {
            Object.assign(t, tree)
            return
          }
          // Everything in a GEDCOM file gets new ids, so nothing here can be overwritten.
          Object.assign(t.persons, tree.persons)
          Object.assign(t.unions, tree.unions)
          Object.assign(t.sources, tree.sources)
          Object.assign(t.media, tree.media)
          t.info.tree.homePersonId ??= tree.info.tree.homePersonId
        })
        if (!done) return
        if (kind === 'backup') setSetting('notDuplicates', notDuplicates)
        set({ preview: null })
        useUi.setState({ compare: null })
        if (how === 'replace') useUi.setState({ focusId: null })
        useUi.getState().show(how === 'replace' ? 'tree' : 'people')
        const home = tree.persons[tree.info.tree.homePersonId ?? '']
        const count = Object.keys(tree.persons).length
        useTree.setState({
          notice: [
            `${count.toLocaleString()} ${count === 1 ? 'person' : 'people'} brought in. Ctrl+Z undoes it.`,
            how === 'replace' && home && `The home person is ${fullName(home)}.`,
            how === 'add' && 'Check the Duplicates page for anyone who is now in twice.',
            ...notes
          ]
            .filter(Boolean)
            .join(' ')
        })
      }),
    saveBackup: () =>
      run('Saving your backup…', () =>
        exportWith(window.desktop.exportBackup, () => useTree.getState().setSetting('lastBackup', new Date().toISOString()))
      ),
    askGedcom: () => set({ exporting: true }),
    saveGedcom: (choices) =>
      run('Saving the GEDCOM file…', async () => {
        await exportWith(() => window.desktop.exportGedcom(choices))
        set({ exporting: false })
      })
  }
})
