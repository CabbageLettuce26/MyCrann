import { X } from 'lucide-react'
import { useState } from 'react'
import { normaliseDate } from '../core/dates/dates'
import { deleteMedia, detachMedia, fullName, linkMedia, unlinkMedia, updatePerson } from '../core/model/edits'
import type { Media, Person } from '../core/model/types'
import { useTree } from '../store/tree'
import { isImage, mediaUrl } from './Avatar'
import { PersonSearch } from './PersonSearch'
import { Button, DateField, FormDialog, TextArea, TextField } from './ui'

/** Shows one photo or document. `person` is set when it was opened from their profile. */
export function MediaDialog({ media, person, onClose }: { media: Media; person?: Person; onClose: () => void }) {
  const { edit, editWithToast } = useTree()
  const persons = useTree((s) => s.history.tree.persons)
  const [draft, setDraft] = useState(media)
  const name = media.title || media.originalName
  const people = Object.values(persons).filter((p) => p.mediaIds.includes(media.id))
  const openFile = () =>
    window.desktop.openMedia(media.fileName).catch(() => useTree.setState({ error: 'That file could not be opened.' }))

  const remove = () => {
    if (person) editWithToast(`Removed a file from ${fullName(person)}`, (t) => detachMedia(t, person.id, media.id))
    else editWithToast(`Deleted ${name}`, (t) => deleteMedia(t, media.id))
    onClose()
  }

  return (
    <FormDialog
      title={name}
      wide
      onClose={onClose}
      onSave={() =>
        edit(`Edit ${name}`, (t) => {
          t.media[media.id] = { ...draft, title: draft.title.trim(), date: normaliseDate(draft.date), notes: draft.notes.trim() }
        })
      }
      extra={
        <Button look="danger" onClick={remove}>
          {person ? 'Remove' : 'Delete'}
        </Button>
      }
    >
      {isImage(media) && <img src={mediaUrl(media)} alt={media.title} className="bg-page max-h-[40vh] min-h-24 w-full rounded-lg object-contain" />}
      <div>
        <Button onClick={() => void openFile()}>Open file</Button>
      </div>
      <div>
        <h3 className="mb-2 font-semibold">People</h3>
        <ul className="mb-2 flex flex-col gap-1">
          {people.map((p) => (
            <li key={p.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate">{fullName(p)}</span>
              {isImage(media) && (
                <Button
                  disabled={p.profileMediaId === media.id}
                  onClick={() => edit(`Change profile photo of ${fullName(p)}`, (t) => updatePerson(t, p.id, { profileMediaId: media.id }))}
                >
                  {p.profileMediaId === media.id ? 'This is the profile photo' : 'Use as profile photo'}
                </Button>
              )}
              {p.id !== person?.id && (
                <Button look="quiet" aria-label={`Unlink ${fullName(p)}`} onClick={() => edit(`Unlink ${fullName(p)} from ${name}`, (t) => unlinkMedia(t, p.id, media.id))}>
                  <X size={15} />
                </Button>
              )}
            </li>
          ))}
        </ul>
        <PersonSearch
          label="Link someone"
          placeholder="Link someone else by name"
          onPick={(p) => edit(`Link ${fullName(p)} to ${name}`, (t) => linkMedia(t, p.id, media.id))}
        />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Title" value={draft.title} onValue={(title) => setDraft({ ...draft, title })} />
        <DateField label="Date" value={draft.date} onValue={(date) => setDraft({ ...draft, date })} />
      </div>
      <TextArea label="Notes" value={draft.notes} onValue={(notes) => setDraft({ ...draft, notes })} />
    </FormDialog>
  )
}
