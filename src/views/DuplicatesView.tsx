import { useMemo, useState } from 'react'
import { Avatar } from '../components/Avatar'
import { PersonPicker, describe } from '../components/PersonSearch'
import { Button } from '../components/ui'
import { findDuplicates, pairKey, strength } from '../core/duplicates/find'
import { CHOICE_FIELDS, choiceValue, defaultChoices, mergePersons, type ChoiceField, type Choices } from '../core/duplicates/merge'
import { fullName } from '../core/model/edits'
import { childrenOf, parentUnions, partnerIn, partnerUnions } from '../core/model/family'
import { EVENT_NAMES, GENDER_NAMES, LIVING_NAMES } from '../core/model/labels'
import type { Id, Person, Tree } from '../core/model/types'
import { useTree } from '../store/tree'
import { useUi } from '../store/ui'

export function DuplicatesView() {
  const tree = useTree((s) => s.history.tree)
  const ignoredList = useTree((s) => s.settings.notDuplicates) as string[] | undefined
  const setSetting = useTree((s) => s.setSetting)
  const [pair, setPair] = useState<{ a: Id | null; b: Id | null }>({ a: null, b: null })
  const found = useMemo(
    () => findDuplicates(tree, new Set(ignoredList)),
    [tree.persons, tree.unions, ignoredList]
  )
  const [a, b] = [tree.persons[pair.a ?? ''], tree.persons[pair.b ?? '']]
  const key = a && b ? pairKey(a.id, b.id) : ''

  return (
    <div className="flex h-full">
      <aside className="border-line flex w-80 shrink-0 flex-col border-r">
        <header className="p-5 pb-3">
          <h1 className="text-2xl font-semibold">Duplicates</h1>
          <p className="text-muted">
            {found.length === 0 ? 'No likely duplicates found.' : `${found.length} possible ${found.length === 1 ? 'pair' : 'pairs'}`}
          </p>
        </header>
        <ul className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {found.slice(0, 300).map((d) => (
            <li key={d.key}>
              <button
                type="button"
                aria-current={d.key === key || undefined}
                onClick={() => setPair({ a: d.a, b: d.b })}
                className="hover:bg-hover aria-[current=true]:bg-hover w-full rounded-lg px-3 py-2.5 text-left transition"
              >
                <span className="block truncate font-medium">{fullName(tree.persons[d.a]!)}</span>
                <span className="block truncate font-medium">{fullName(tree.persons[d.b]!)}</span>
                <span className="text-muted block text-xs">
                  <strong className="text-accent">{strength(d.score)}</strong> · {d.reasons.join(', ')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <div className="min-w-0 flex-1 overflow-y-auto p-6">
        <div className="bg-panel mb-4 flex gap-6 rounded-2xl p-5 shadow-sm">
          <PersonPicker label="First record" person={a} onPick={(p) => setPair({ ...pair, a: p.id })} />
          <PersonPicker label="Second record" person={b} onPick={(p) => setPair({ ...pair, b: p.id })} />
        </div>
        {a && b && a !== b ? (
          <MergeForm
            key={`${a.id} ${b.id}`}
            tree={tree}
            a={a}
            b={b}
            onDone={() => setPair({ a: null, b: null })}
            onDifferent={() => {
              setSetting('notDuplicates', [...(ignoredList ?? []), key])
              setPair({ a: null, b: null })
            }}
          />
        ) : (
          <p className="text-muted px-1">Pick a pair from the list, or choose any two people above to compare them.</p>
        )}
        {(ignoredList?.length ?? 0) > 0 && (
          <Button look="quiet" className="mt-4" onClick={() => setSetting('notDuplicates', [])}>
            Show the {ignoredList!.length} marked as different again
          </Button>
        )}
      </div>
    </div>
  )
}

const FIELD_NAMES: Record<ChoiceField, string> = {
  firstName: 'First name',
  middleName: 'Middle name',
  lastName: 'Last name',
  suffix: 'Suffix',
  gender: 'Gender',
  living: 'Living',
  profileMediaId: 'Profile photo',
  birth: EVENT_NAMES.birth,
  christening: EVENT_NAMES.christening,
  death: EVENT_NAMES.death,
  burial: EVENT_NAMES.burial
}

function display(person: Person, field: ChoiceField): string {
  if (field === 'gender') return choiceValue(person, field) && GENDER_NAMES[person.gender]
  if (field === 'living') return choiceValue(person, field) && LIVING_NAMES[person.living]
  return choiceValue(person, field)
}

function MergeForm({ tree, a, b, onDone, onDifferent }: {
  tree: Tree
  a: Person
  b: Person
  onDone: () => void
  onDifferent: () => void
}) {
  const editWithToast = useTree((s) => s.editWithToast)
  const [choices, setChoices] = useState<Choices>(() => defaultChoices(a, b))
  const fields = CHOICE_FIELDS.filter((f) => choiceValue(a, f) || choiceValue(b, f))

  const merge = () => {
    const merged = editWithToast(`Merged ${fullName(b)} into ${fullName(a)}`, (t) => mergePersons(t, a.id, b.id, choices))
    if (!merged) return
    if (useUi.getState().focusId === b.id) useUi.setState({ focusId: a.id })
    onDone()
  }

  return (
    <section aria-label="Compare" className="bg-panel rounded-2xl p-5 shadow-sm">
      <div className="grid grid-cols-[8rem_1fr_1fr] gap-x-3">
        <span />
        {[a, b].map((person) => (
          <div key={person.id} className="flex items-center gap-3 pb-3">
            <Avatar person={person} size={44} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{fullName(person)}</p>
              <p className="text-muted truncate text-xs">{describe(tree, person)}</p>
            </div>
          </div>
        ))}
        {fields.map((field) => (
          <fieldset key={field} className="border-line contents">
            <legend className="sr-only">{FIELD_NAMES[field]}</legend>
            <span className="text-muted border-line border-t py-2">{FIELD_NAMES[field]}</span>
            {([['keep', a], ['remove', b]] as const).map(([side, person]) => (
              <label
                key={side}
                className={`border-line flex items-start gap-2 border-t px-1 py-2 ${choices[field] === side ? 'font-medium' : 'text-muted'}`}
              >
                <input
                  type="radio"
                  name={field}
                  className="accent-accent mt-0.5 size-4 shrink-0"
                  checked={choices[field] === side}
                  onChange={() => setChoices({ ...choices, [field]: side })}
                />
                {field === 'profileMediaId' && person.profileMediaId ? (
                  <Avatar person={person} size={40} />
                ) : (
                  <span className="min-w-0 break-words">{display(person, field) || 'Nothing recorded'}</span>
                )}
              </label>
            ))}
          </fieldset>
        ))}
        {combined(tree, a, b).map(([name, left, right]) => (
          <div key={name} className="contents">
            <span className="text-muted border-line border-t py-2">{name}</span>
            <span className="border-line border-t px-1 py-2 break-words">{left}</span>
            <span className="border-line border-t px-1 py-2 break-words">{right}</span>
          </div>
        ))}
      </div>
      <p className="text-muted border-line mt-1 border-t pt-4">
        Merging makes one record. Families, life events, sources, photos and life sketches from both are kept. Names you don’t choose are saved as
        other names.
      </p>
      <div className="mt-4 flex gap-2">
        <Button look="primary" onClick={merge}>
          Merge into one person
        </Button>
        <Button onClick={onDifferent}>These are different people</Button>
      </div>
    </section>
  )
}

/** Things kept from both sides, shown to help decide. */
function combined(tree: Tree, a: Person, b: Person): [string, string, string][] {
  const names = (ids: (Id | undefined)[]) =>
    ids.map((id) => tree.persons[id ?? '']).filter((p) => p !== undefined).map(fullName).join(', ') || 'None'
  const count = (items: unknown[], word: string) => `${items.length} ${word}${items.length === 1 ? '' : 's'}`
  const row = (name: string, value: (p: Person) => string): [string, string, string] => [name, value(a), value(b)]
  return [
    row('Parents', (p) => names(parentUnions(tree, p.id).flatMap((u) => u.partnerIds))),
    row('Partners', (p) => names(partnerUnions(tree, p.id).map((u) => partnerIn(u, p.id)))),
    row('Children', (p) => names(partnerUnions(tree, p.id).flatMap((u) => childrenOf(tree, u).map((c) => c.id)))),
    row('Records', (p) => [count(p.events, 'event'), count(p.citations, 'source'), count(p.mediaIds, 'file')].join(', '))
  ]
}
