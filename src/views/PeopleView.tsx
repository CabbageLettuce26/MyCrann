import { House } from 'lucide-react'
import { useMemo, useState } from 'react'
import { describe } from '../components/PersonSearch'
import { Avatar } from '../components/Avatar'
import { TextField } from '../components/ui'
import { fullName } from '../core/model/edits'
import { searchPeople } from '../core/search'
import { useTree } from '../store/tree'
import { useUi } from '../store/ui'
import { NoPeople } from './NoPeople'

export function PeopleView() {
  const tree = useTree((s) => s.history.tree)
  const { openPerson, openMenu } = useUi()
  const [filter, setFilter] = useState('')
  const people = useMemo(() => searchPeople(tree, filter), [tree, filter])
  const total = Object.keys(tree.persons).length

  if (total === 0) return <NoPeople />

  return (
    <div className="mx-auto max-w-4xl p-6">
      <header className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">People</h1>
          <p className="text-muted">
            {filter.trim() ? `${people.length} of ${total}` : total} {total === 1 ? 'person' : 'people'}
          </p>
        </div>
        <TextField label="Filter by name or year" className="w-64" value={filter} onValue={setFilter} />
      </header>
      <ul className="bg-panel divide-line divide-y overflow-hidden rounded-2xl shadow-sm">
        {people.map((person) => (
          // Rows off screen are skipped, which keeps very long lists quick.
          <li key={person.id} className="[contain-intrinsic-size:auto_60px] [content-visibility:auto]">
            <button
              type="button"
              className="hover:bg-hover flex w-full items-center gap-3 px-5 py-3 text-left transition"
              onClick={() => openPerson(person.id)}
              onContextMenu={(event) => {
                event.preventDefault()
                openMenu(person.id, event.clientX, event.clientY)
              }}
            >
              <Avatar person={person} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{fullName(person)}</span>
                <span className="text-muted block truncate text-xs">{describe(tree, person)}</span>
              </span>
              {tree.info.tree.homePersonId === person.id && <House size={16} className="text-accent" aria-label="Home person" />}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
