import { useState } from 'react'
import { FormDialog, Select, TextField } from '../../components/ui'
import { fullName, updatePerson } from '../../core/model/edits'
import { GENDER_NAMES, LIVING_NAMES } from '../../core/model/labels'
import type { Person } from '../../core/model/types'
import { useTree } from '../../store/tree'

const toList = (text: string) => text.split(',').map((n) => n.trim()).filter(Boolean)

export function PersonDialog({ person, onClose }: { person: Person; onClose: () => void }) {
  const edit = useTree((s) => s.edit)
  const [draft, setDraft] = useState({
    firstName: person.firstName,
    middleName: person.middleName,
    lastName: person.lastName,
    suffix: person.suffix,
    gender: person.gender,
    living: person.living
  })
  const [nicknames, setNicknames] = useState(person.nicknames.join(', '))
  const [alternateNames, setAlternateNames] = useState(person.alternateNames.join(', '))
  const text = (key: 'firstName' | 'middleName' | 'lastName' | 'suffix') => ({
    value: draft[key],
    onValue: (value: string) => setDraft({ ...draft, [key]: value })
  })

  return (
    <FormDialog
      title="Edit details"
      onClose={onClose}
      onSave={() =>
        edit(`Edit ${fullName(person)}`, (t) =>
          updatePerson(t, person.id, {
            ...draft,
            firstName: draft.firstName.trim(),
            middleName: draft.middleName.trim(),
            lastName: draft.lastName.trim(),
            suffix: draft.suffix.trim(),
            nicknames: toList(nicknames),
            alternateNames: toList(alternateNames)
          })
        )
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <TextField label="First name" autoFocus {...text('firstName')} />
        <TextField label="Middle name" {...text('middleName')} />
        <TextField label="Last name (at birth)" {...text('lastName')} />
        <TextField label="Suffix" placeholder="Jr, Sr, III" {...text('suffix')} />
        <TextField label="Nicknames" placeholder="Separate with commas" value={nicknames} onValue={setNicknames} />
        <TextField label="Other names and spellings" placeholder="Separate with commas" value={alternateNames} onValue={setAlternateNames} />
        <Select label="Gender" value={draft.gender} onValue={(gender) => setDraft({ ...draft, gender })} options={GENDER_NAMES} />
        <Select label="Living or deceased" value={draft.living} onValue={(living) => setDraft({ ...draft, living })} options={LIVING_NAMES} />
      </div>
    </FormDialog>
  )
}
