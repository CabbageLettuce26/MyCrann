import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, DateField, FormDialog, Select, TextArea, TextField } from '../../components/ui'
import { dateYear, normaliseDate } from '../../core/dates/dates'
import { deleteEvent, fullName, newEvent, saveEvent } from '../../core/model/edits'
import { findEvent } from '../../core/model/family'
import { EVENT_NAMES, VITAL_TYPES, eventTitle, isVital } from '../../core/model/labels'
import type { EventType, LifeEvent, Person } from '../../core/model/types'
import { useTree } from '../../store/tree'

const row = 'hover:bg-hover -mx-2 flex w-[calc(100%+1rem)] gap-4 rounded-lg px-2 py-2 text-left transition'

export function VitalsSection({ person }: { person: Person }) {
  const [editing, setEditing] = useState<LifeEvent | null>(null)
  return (
    <Card title="Vital details">
      {VITAL_TYPES.map((type) => {
        const event = findEvent(person, type)
        return (
          <button key={type} type="button" className={row} onClick={() => setEditing(event ?? newEvent(type))}>
            <span className="text-muted w-28 shrink-0">{EVENT_NAMES[type]}</span>
            {event ? <EventText event={event} /> : <span className="text-accent font-medium">Add</span>}
          </button>
        )
      })}
      {editing && <EventDialog person={person} event={editing} onClose={() => setEditing(null)} />}
    </Card>
  )
}

export function FactsSection({ person }: { person: Person }) {
  const [editing, setEditing] = useState<LifeEvent | null>(null)
  // A second birth or death record, e.g. from an import, is shown here so it is never hidden.
  const facts = person.events
    .filter((e) => !isVital(e.type) || findEvent(person, e.type) !== e)
    .sort((a, b) => (dateYear(a.date) ?? 9999) - (dateYear(b.date) ?? 9999))
  return (
    <Card
      title="Life events"
      action={
        <Button onClick={() => setEditing(newEvent('occupation'))}>
          <Plus size={14} /> Add event
        </Button>
      }
    >
      {facts.length === 0 && <p className="text-muted">Jobs, homes, schools, emigration, military service and more.</p>}
      {facts.map((event) => (
        <button key={event.id} type="button" className={row} onClick={() => setEditing(event)}>
          <span className="text-muted w-28 shrink-0">{eventTitle(event)}</span>
          <EventText event={event} />
        </button>
      ))}
      {editing && <EventDialog person={person} event={editing} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function EventText({ event }: { event: LifeEvent }) {
  const main = [event.type !== 'custom' && event.label, event.date].filter(Boolean).join(', ')
  return (
    <span className="min-w-0 break-words">
      <span className="block font-medium">{main || (event.place ? '' : 'Date unknown')}</span>
      {event.place && <span className="block">{event.place}</span>}
      {event.notes && <span className="text-muted block whitespace-pre-wrap">{event.notes}</span>}
    </span>
  )
}

const LABELS: Partial<Record<EventType, string>> = {
  occupation: 'Job',
  education: 'School or course',
  military: 'Unit or rank',
  custom: 'Name of the event'
}

function EventDialog({ person, event, onClose }: { person: Person; event: LifeEvent; onClose: () => void }) {
  const { edit, editWithToast } = useTree()
  const [draft, setDraft] = useState(event)
  const [hint, setHint] = useState('')
  const exists = person.events.some((e) => e.id === event.id)
  const vital = isVital(event.type)
  const set = (fields: Partial<LifeEvent>) => setDraft({ ...draft, ...fields })
  const who = fullName(person)
  const labelName = LABELS[draft.type]

  const save = () => {
    const saved = {
      ...draft,
      label: draft.label.trim(),
      date: normaliseDate(draft.date),
      place: draft.place.trim(),
      notes: draft.notes.trim()
    }
    const blank = !saved.label && !saved.date && !saved.place && !saved.notes
    // A blank death or burial still says something: that the person has died.
    if (blank && saved.type !== 'death' && saved.type !== 'burial') {
      setHint('Fill in at least one box.')
      return false
    }
    return edit(`Edit ${eventTitle(saved).toLowerCase()} of ${who}`, (t) => saveEvent(t, person.id, saved))
  }

  return (
    <FormDialog
      title={exists ? `Edit ${eventTitle(event).toLowerCase()}` : vital ? `Add ${EVENT_NAMES[event.type].toLowerCase()}` : 'Add life event'}
      onClose={onClose}
      onSave={save}
      extra={
        exists && (
          <Button
            look="danger"
            onClick={() => {
              editWithToast(`Deleted ${eventTitle(event).toLowerCase()} of ${who}`, (t) => deleteEvent(t, person.id, event.id))
              onClose()
            }}
          >
            Delete
          </Button>
        )
      }
    >
      {!vital && (
        <Select
          label="Type"
          value={draft.type}
          onValue={(type) => set({ type })}
          options={(Object.entries(EVENT_NAMES) as [EventType, string][]).filter(([type]) => !isVital(type))}
        />
      )}
      {(labelName || draft.label) && (
        <TextField label={labelName ?? 'Details'} value={draft.label} onValue={(label) => set({ label })} />
      )}
      <DateField label="Date" autoFocus value={draft.date} onValue={(date) => set({ date })} />
      <TextField label="Place" placeholder="Townland, parish, county, country" value={draft.place} onValue={(place) => set({ place })} />
      <TextArea label="Notes" value={draft.notes} onValue={(notes) => set({ notes })} />
      {(event.type === 'death' || event.type === 'burial') && (
        <p className="text-muted text-xs">If you don’t know when, save it blank. The person will be marked as deceased.</p>
      )}
      {hint && <p className="text-danger">{hint}</p>}
    </FormDialog>
  )
}
