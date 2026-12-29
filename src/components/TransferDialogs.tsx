import { useState } from 'react'
import type { ImportPreview } from '../core/api'
import { useTransfer } from '../store/transfer'
import { useTree } from '../store/tree'
import { Button, Dialog } from './ui'

export function TransferDialogs() {
  const { preview, exporting, busy } = useTransfer()
  return (
    <>
      {preview && <ImportDialog key={preview.fileName} preview={preview} />}
      {exporting && <GedcomDialog />}
      {busy && !preview && !exporting && (
        <p role="status" className="bg-ink text-page animate-appear fixed right-6 bottom-6 z-30 rounded-xl px-4 py-3 shadow-xl">
          {busy}
        </p>
      )}
    </>
  )
}

export const showDate = (iso: string): string =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })

function ImportDialog({ preview }: { preview: ImportPreview }) {
  const { accept, cancel, busy } = useTransfer()
  const people = useTree((s) => Object.keys(s.history.tree.persons).length)
  const isBackup = preview.kind === 'backup'
  const counts: [string, number][] = [
    ['People', preview.people],
    ['Families', preview.families],
    ['Sources', preview.sources],
    ['Photos and documents', preview.media]
  ]
  return (
    <Dialog title={isBackup ? 'Restore a backup' : 'Import a GEDCOM file'} onClose={() => !busy && cancel()}>
      <div className="flex flex-col gap-4 overflow-y-auto px-6 pb-5">
        <div>
          <p className="font-medium break-all">{preview.fileName}</p>
          <p className="text-muted">{isBackup ? `“${preview.treeName}”, saved ${showDate(preview.created)}` : 'From another family tree program'}</p>
        </div>
        <dl className="bg-page grid grid-cols-4 gap-2 rounded-xl p-4">
          {counts.map(([name, count]) => (
            <div key={name}>
              <dd className="text-xl font-semibold tabular-nums">{count.toLocaleString()}</dd>
              <dt className="text-muted text-xs">{name}</dt>
            </div>
          ))}
        </dl>
        {preview.notes.length > 0 && (
          <ul className="text-muted flex list-disc flex-col gap-1 pl-5">
            {preview.notes.map((note) => (
              <li key={note} className="break-words">
                {note}
              </li>
            ))}
          </ul>
        )}
        {people > 0 && (
          <p>
            Your tree has {people.toLocaleString()} {people === 1 ? 'person' : 'people'} now.{' '}
            {isBackup ? 'Restoring replaces them all with the backup.' : 'You can add these people beside them, or replace your tree.'} A backup of your
            tree is made first.
          </p>
        )}
      </div>
      <footer className="border-line flex items-center gap-2 border-t px-6 py-4">
        <p role="status" className="text-muted mr-auto">
          {busy}
        </p>
        <Button disabled={!!busy} onClick={cancel}>
          Cancel
        </Button>
        {people > 0 && (
          <Button look="danger" disabled={!!busy} onClick={() => void accept('replace')}>
            {isBackup ? 'Restore and replace' : 'Replace my tree'}
          </Button>
        )}
        {(people === 0 || !isBackup) && (
          <Button look="primary" disabled={!!busy || preview.people === 0} onClick={() => void accept(people === 0 ? 'replace' : 'add')}>
            {people > 0 ? 'Add to my tree' : isBackup ? 'Restore' : 'Import'}
          </Button>
        )}
      </footer>
    </Dialog>
  )
}

function GedcomDialog() {
  const { saveGedcom, cancel, busy } = useTransfer()
  const hasMedia = useTree((s) => Object.keys(s.history.tree.media).length > 0)
  const [hideLiving, setHideLiving] = useState(true)
  const [photos, setPhotos] = useState(true)
  return (
    <Dialog title="Export a GEDCOM file" onClose={() => !busy && cancel()}>
      <div className="flex flex-col gap-4 overflow-y-auto px-6 pb-5">
        <p className="text-muted">For moving your tree to another program or giving it to a relative.</p>
        <Check label="Hide living people’s details" checked={hideLiving} onValue={setHideLiving}>
          Only their names, gender and family links are included. Untick this to move your whole tree to another program.
        </Check>
        {hasMedia && (
          <Check label="Include photos and documents" checked={photos} onValue={setPhotos}>
            Copies go in a folder beside the file. Keep the two together.
          </Check>
        )}
      </div>
      <footer className="border-line flex items-center gap-2 border-t px-6 py-4">
        <p role="status" className="text-muted mr-auto">
          {busy}
        </p>
        <Button disabled={!!busy} onClick={cancel}>
          Cancel
        </Button>
        <Button look="primary" disabled={!!busy} onClick={() => void saveGedcom({ hideLiving, photos })}>
          Choose where to save
        </Button>
      </footer>
    </Dialog>
  )
}

function Check({ label, checked, onValue, children }: { label: string; checked: boolean; onValue: (value: boolean) => void; children: string }) {
  return (
    <label className="flex items-start gap-3">
      <input type="checkbox" className="accent-accent mt-0.5 size-4 shrink-0" checked={checked} onChange={(e) => onValue(e.target.checked)} />
      <span>
        <span className="block font-medium">{label}</span>
        <span className="text-muted">{children}</span>
      </span>
    </label>
  )
}
