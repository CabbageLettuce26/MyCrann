import { useState } from 'react'
import { Button, Card, Select, TextField } from '../components/ui'
import { backupTime } from '../core/backupName'
import { fullName } from '../core/model/edits'
import { showDate } from '../components/TransferDialogs'
import { useTransfer } from '../store/transfer'
import { useTree } from '../store/tree'
import { useUi } from '../store/ui'

export function SettingsView() {
  const { history, settings, setSetting, edit, backups, dataDir } = useTree()
  const openPerson = useUi((s) => s.openPerson)
  const { info, persons } = history.tree
  const home = info.tree.homePersonId ? persons[info.tree.homePersonId] : undefined

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Card title="Tree">
        <div className="flex flex-col gap-4">
          <TreeName
            key={info.tree.name}
            name={info.tree.name}
            onSave={(name) => edit('Rename tree', (t) => void (t.info.tree.name = name))}
          />
          <div className="flex items-center justify-between gap-3">
            <p>
              Home person: <strong>{home ? fullName(home) : 'not chosen yet'}</strong>
            </p>
            {home && <Button onClick={() => openPerson(home.id)}>Open profile</Button>}
          </div>
          {!home && <p className="text-muted">Open someone’s profile and choose “Set as home person”.</p>}
        </div>
      </Card>
      <Card title="Appearance">
        <Select
          label="Theme"
          value={(settings.theme as string | undefined) ?? 'system'}
          onValue={(theme) => setSetting('theme', theme)}
          options={{ system: 'Match Windows', light: 'Light', dark: 'Dark' } as Record<string, string>}
        />
      </Card>
      <BackupCard backups={backups} last={settings.lastBackup as string | undefined} />
      <Card title="Your data" action={<Button onClick={() => void window.desktop.openDataFolder()}>Open folder</Button>}>
        <p className="break-all">{dataDir}</p>
        <p className="text-muted mt-1">
          Everything stays on this computer.
        </p>
      </Card>
    </div>
  )
}

function BackupCard({ backups, last }: { backups: string[]; last: string | undefined }) {
  const { open, saveBackup, askGedcom, busy } = useTransfer()
  const [chosen, setChosen] = useState(backups[0] ?? '')
  const isEmpty = useTree((s) => Object.keys(s.history.tree.persons).length === 0)
  return (
    <Card title="Backup, import and export">
      <div className="flex flex-col gap-5">
        <div>
          <div className="flex flex-wrap gap-2">
            <Button look="primary" disabled={!!busy || isEmpty} onClick={() => void saveBackup()}>
              Save a full backup
            </Button>
            <Button disabled={!!busy} onClick={() => void open()}>
              Restore or import a file
            </Button>
            <Button disabled={!!busy || isEmpty} onClick={askGedcom}>
              Export GEDCOM
            </Button>
          </div>
          <p className="text-muted mt-2">
            {last ? `Last full backup: ${showDate(last)}.` : 'No full backup saved yet.'} A full backup holds everything, photos included. Keep one on a USB
            stick or another computer.
          </p>
        </div>
        {backups.length > 0 && (
          <div>
            <div className="flex items-end gap-2">
              <Select
                className="flex-1"
                label="Go back to an automatic backup"
                value={chosen}
                onValue={setChosen}
                options={backups.map((name): [string, string] => [name, showDate(backupTime(name))])}
              />
              <Button className="mb-0.5" disabled={!!busy || !chosen} onClick={() => void open(chosen)}>
                Look at this one
              </Button>
            </div>
            <p className="text-muted mt-2">Made each time MyCrann opens, and when it closes after changes. Nothing changes until you confirm.</p>
          </div>
        )}
      </div>
    </Card>
  )
}

function TreeName({ name, onSave }: { name: string; onSave: (name: string) => void }) {
  const [draft, setDraft] = useState(name)
  return (
    <TextField
      label="Tree name"
      value={draft}
      onValue={setDraft}
      onBlur={() => {
        const next = draft.trim()
        if (next && next !== name) onSave(next)
        else setDraft(name)
      }}
    />
  )
}
