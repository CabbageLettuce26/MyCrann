import { Search } from 'lucide-react'
import { useId, useMemo, useState, type RefObject } from 'react'
import { fullName } from '../core/model/edits'
import { lifespan, parentUnions } from '../core/model/family'
import type { Person, Tree } from '../core/model/types'
import { searchPeople } from '../core/search'
import { useTree } from '../store/tree'
import { Avatar } from './Avatar'

/** Dates and parents, to tell people with the same name apart. */
export function describe(tree: Tree, person: Person): string {
  const parents = parentUnions(tree, person.id)[0]
    ?.partnerIds.map((id) => tree.persons[id])
    .filter((p) => p !== undefined)
    .map(fullName)
  return [lifespan(person), parents?.length && `child of ${parents.join(' and ')}`].filter(Boolean).join(' · ')
}

/** A search box with a list of matching people underneath. */
export function PersonSearch({ label, placeholder, inputRef, onPick }: {
  label: string
  placeholder: string
  inputRef?: RefObject<HTMLInputElement | null>
  onPick: (person: Person) => void
}) {
  const id = useId()
  const tree = useTree((s) => s.history.tree)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const results = useMemo(() => (query.trim() ? searchPeople(tree, query, 8) : []), [tree, query])
  const showing = open && query.trim() !== ''

  const pick = (person: Person | undefined) => {
    if (!person) return
    onPick(person)
    setQuery('')
    setOpen(false)
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }

  return (
    <div className="relative w-full">
      <Search size={16} className="text-muted pointer-events-none absolute top-2.5 left-3" />
      <input
        ref={inputRef}
        role="combobox"
        aria-label={label}
        aria-expanded={showing}
        aria-controls={id}
        aria-activedescendant={showing && results[active] ? `${id}-${active}` : undefined}
        placeholder={placeholder}
        className="border-line bg-panel focus:border-accent h-9 w-full rounded-lg border pr-3 pl-9 outline-none"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive(Math.min(active + 1, results.length - 1))
          else if (e.key === 'ArrowUp') setActive(Math.max(active - 1, 0))
          else if (e.key === 'Enter') pick(results[active])
          else if (e.key === 'Escape' && showing) setOpen(false)
          else return
          e.preventDefault()
        }}
      />
      {showing && (
        <ul
          id={id}
          role="listbox"
          className="border-line bg-panel animate-appear absolute z-20 mt-1.5 max-h-80 w-full overflow-y-auto rounded-xl border p-1.5 shadow-xl"
        >
          {results.length === 0 && <li className="text-muted px-3 py-2">No one found</li>}
          {results.map((person, index) => (
            <li
              key={person.id}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === active}
              className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 ${index === active ? 'bg-hover' : ''}`}
              onMouseMove={() => setActive(index)}
              // Mouse down, because the box losing focus closes the list before a click lands.
              onMouseDown={(e) => {
                e.preventDefault()
                pick(person)
              }}
            >
              <Avatar person={person} size={32} />
              <span className="min-w-0">
                <span className="block truncate font-medium">{fullName(person)}</span>
                <span className="text-muted block truncate text-xs">{describe(tree, person)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Shows the chosen person, with a search box for choosing another. */
export function PersonPicker({ label, person, onPick }: { label: string; person: Person | undefined; onPick: (person: Person) => void }) {
  const tree = useTree((s) => s.history.tree)
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-2 flex h-11 items-center gap-3">
        {person ? (
          <>
            <Avatar person={person} size={40} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{fullName(person)}</p>
              <p className="text-muted truncate text-xs">{describe(tree, person)}</p>
            </div>
          </>
        ) : (
          <p className="text-muted">{label}: no one chosen yet</p>
        )}
      </div>
      <PersonSearch label={label} placeholder={person ? 'Choose someone else' : 'Type a name'} onPick={onPick} />
    </div>
  )
}
