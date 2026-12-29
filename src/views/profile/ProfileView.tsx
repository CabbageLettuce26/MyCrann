import { Camera, House, Pencil, Trash2, TreeDeciduous } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Avatar } from '../../components/Avatar'
import { Button, Card } from '../../components/ui'
import { isLiving } from '../../core/dates/living'
import { deletePerson, fullName, setHomePerson, updatePerson } from '../../core/model/edits'
import { birthYear, lifespan } from '../../core/model/family'
import type { Id, Person } from '../../core/model/types'
import { pickMedia } from '../../store/media'
import { useTree } from '../../store/tree'
import { focusPerson, useUi } from '../../store/ui'
import { NoPeople } from '../NoPeople'
import { VitalsSection, FactsSection } from './EventsSection'
import { FamilySection } from './FamilySection'
import { PersonDialog } from './PersonDialog'
import { PhotosSection } from './PhotosSection'
import { SourcesSection } from './SourcesSection'

export function ProfileView() {
  const tree = useTree((s) => s.history.tree)
  const focusId = useUi((s) => s.focusId)
  const person = focusPerson(tree, focusId)
  if (!person) return <NoPeople />
  return <Profile key={person.id} person={person} />
}

function Profile({ person }: { person: Person }) {
  return (
    <article className="animate-appear mx-auto grid max-w-6xl grid-cols-1 gap-4 p-6 lg:grid-cols-[1fr_18rem] xl:grid-cols-[1fr_24rem]">
      <ProfileHeader person={person} />
      <div className="flex min-w-0 flex-col gap-4">
        <VitalsSection person={person} />
        <FamilySection person={person} />
        <FactsSection person={person} />
        <SourcesSection person={person} />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <PhotosSection person={person} />
        <Card title="Life sketch">
          <Biography id={person.id} saved={person.biography} />
        </Card>
      </div>
    </article>
  )
}

function ProfileHeader({ person }: { person: Person }) {
  const { edit, editWithToast } = useTree()
  const isHome = useTree((s) => s.history.tree.info.tree.homePersonId === person.id)
  const { show, focusOn } = useUi()
  const [editing, setEditing] = useState(false)
  const name = fullName(person)
  const others = [...person.nicknames.map((n) => `“${n}”`), ...person.alternateNames]

  return (
    <header className="bg-panel col-span-full flex items-center gap-5 rounded-2xl p-6 shadow-sm">
      <button
        type="button"
        aria-label="Add a photo"
        title="Add a photo"
        className="group relative rounded-full"
        onClick={() => void pickMedia(person, true)}
      >
        <Avatar person={person} size={96} />
        <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
          <Camera size={24} />
        </span>
      </button>
      <div className="min-w-0 flex-1">
        <h1 className="text-2xl font-semibold break-words">{name}</h1>
        {others.length > 0 && <p className="text-muted">{others.join(', ')}</p>}
        <p className="mt-1 flex flex-wrap items-center gap-2">
          <span>{lifespan(person)}</span>
          <span className="border-line text-muted rounded-md border px-2 py-0.5 text-xs">
            {!isLiving(person) ? 'Deceased' : person.living === 'living' || birthYear(person) ? 'Living' : 'Treated as living'}
          </span>
        </p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={() => focusOn(person.id)}>
          <TreeDeciduous size={14} /> Show in tree
        </Button>
        <Button onClick={() => setEditing(true)}>
          <Pencil size={14} /> Edit details
        </Button>
        {isHome ? (
          <span className="text-accent flex h-8 items-center gap-1.5 px-2 font-medium">
            <House size={15} /> Home person
          </span>
        ) : (
          <Button onClick={() => edit(`Set ${name} as home person`, (t) => setHomePerson(t, person.id))}>
            <House size={14} /> Set as home person
          </Button>
        )}
        <Button
          look="danger"
          aria-label={`Delete ${name}`}
          onClick={() => {
            if (editWithToast(`Deleted ${name}`, (t) => deletePerson(t, person.id))) show('people')
          }}
        >
          <Trash2 size={15} />
        </Button>
      </div>
      {editing && <PersonDialog person={person} onClose={() => setEditing(false)} />}
    </header>
  )
}

/** Saves after a short pause in typing, and when you leave the box or the page. */
function Biography({ id, saved }: { id: Id; saved: string }) {
  const [draft, setDraft] = useState(saved)
  const latest = useRef(draft)
  latest.current = draft

  const commit = () => {
    const { history, edit } = useTree.getState()
    const person = history.tree.persons[id]
    const text = latest.current
    if (person && person.biography !== text) {
      edit(`Edit life sketch of ${fullName(person)}`, (t) => updatePerson(t, id, { biography: text }))
    }
  }

  // Undo and redo change the saved text from outside.
  useEffect(() => setDraft(saved), [saved])
  useEffect(() => {
    if (draft === saved) return
    const timer = setTimeout(commit, 1000)
    return () => clearTimeout(timer)
  }, [draft])
  useEffect(() => commit, [])

  return (
    <textarea
      aria-label="Life sketch"
      rows={10}
      placeholder="Write their story here."
      className="border-line bg-page focus:border-accent w-full resize-y rounded-lg border p-3 leading-relaxed outline-none"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
    />
  )
}
