import { ArrowLeftRight } from 'lucide-react'
import { useMemo } from 'react'
import { CardChart } from '../components/chart/CardChart'
import { PersonPicker } from '../components/PersonSearch'
import { Button } from '../components/ui'
import { findRelationships } from '../core/kinship/relationship'
import { layoutPath } from '../core/layout/path'
import { fullName } from '../core/model/edits'
import { useTree } from '../store/tree'
import { focusPerson, useUi } from '../store/ui'
import { NoPeople } from './NoPeople'

export function RelationshipView() {
  const tree = useTree((s) => s.history.tree)
  const { focusId, compare, setCompare } = useUi()
  const homeId = tree.info.tree.homePersonId
  // Until two people are chosen, start with the home person and whoever is in focus.
  const a = tree.persons[compare?.a ?? homeId ?? '']
  const other = compare ? compare.b : focusPerson(tree, focusId)?.id
  const b = tree.persons[(compare || other !== a?.id ? other : null) ?? '']
  const results = useMemo(
    () => (a && b ? { there: findRelationships(tree, a.id, b.id), back: findRelationships(tree, b.id, a.id) } : null),
    [tree.persons, tree.unions, a?.id, b?.id]
  )
  const first = results?.there[0]
  const layout = useMemo(() => (first ? layoutPath(tree, first.path) : null), [first, tree.unions])
  if (Object.keys(tree.persons).length === 0) return <NoPeople />

  const same = a && b && a.id === b.id
  const names = a && b ? [fullName(a), fullName(b)] : []

  return (
    <div className="flex h-full flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">Relationship calculator</h1>
      <div className="bg-panel flex items-end gap-4 rounded-2xl p-5 shadow-sm">
        <PersonPicker label="First person" person={a} onPick={(p) => setCompare({ a: p.id, b: b?.id ?? null })} />
        <Button aria-label="Swap" title="Swap" className="mb-0.5" onClick={() => setCompare({ a: b?.id ?? null, b: a?.id ?? null })}>
          <ArrowLeftRight size={15} />
        </Button>
        <PersonPicker label="Second person" person={b} onPick={(p) => setCompare({ a: a?.id ?? null, b: p.id })} />
      </div>

      {same && <p className="text-muted px-1">Choose two different people.</p>}
      {results && !same && (
        <section aria-label="Result" className="bg-panel rounded-2xl px-5 py-4 shadow-sm">
          {first ? (
            <>
              <p className="text-lg">
                {names[1]} is {names[0]}’s <strong className="text-accent">{first.label}</strong>
              </p>
              {results.back[0] && (
                <p className="text-muted">
                  {names[0]} is {names[1]}’s {results.back[0].label}
                </p>
              )}
              {results.there.slice(1).map((r) => (
                <p key={r.label} className="mt-1">
                  Also: {r.label}
                </p>
              ))}
              {first.notes.map((note) => (
                <p key={note} className="text-muted mt-1">
                  {note}
                </p>
              ))}
            </>
          ) : (
            <p className="text-lg">No link found between {names[0]} and {names[1]} in this tree.</p>
          )}
        </section>
      )}
      {layout && !same && (
        <div className="border-line min-h-72 flex-1 overflow-hidden rounded-2xl border">
          <CardChart key={`${a!.id} ${b!.id}`} layout={layout} centreKey="path" legend={false} label={`Path from ${names[0]} to ${names[1]}`} />
        </div>
      )}
    </div>
  )
}
