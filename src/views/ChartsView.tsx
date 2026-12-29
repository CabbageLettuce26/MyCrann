import { useMemo, useState, type ReactNode } from 'react'
import { CardChart } from '../components/chart/CardChart'
import { ChartPanel, Choice, LIMITS, toCount } from '../components/chart/ChartPanel'
import { FanChart } from '../components/chart/FanChart'
import { layoutFamily, layoutHourglass, mainParents, type Direction } from '../core/layout/cards'
import { layoutFan } from '../core/layout/fan'
import { fullName } from '../core/model/edits'
import { parentUnions } from '../core/model/family'
import type { Id, Person, Tree } from '../core/model/types'
import { useTree } from '../store/tree'
import { focusPerson, useUi } from '../store/ui'
import { NoPeople } from './NoPeople'

const TYPES = { pedigree: 'Pedigree', descendants: 'Descendants', fan: 'Fan', family: 'Family Overview' }

const DEFAULTS = {
  type: 'pedigree' as keyof typeof TYPES,
  pedigreeLimit: '4',
  pedigreeDirection: 'left' as Direction,
  descendantLimit: '4',
  descendantDirection: 'down' as Direction,
  fanLimit: '5',
  fanSweep: '270'
}

type ChartSettings = typeof DEFAULTS

interface ChartProps {
  tree: Tree
  person: Person
  settings: ChartSettings
  set: (change: Partial<ChartSettings>) => void
  /** The buttons for switching chart. */
  tabs: ReactNode
}

export function ChartsView() {
  const tree = useTree((s) => s.history.tree)
  const saved = useTree((s) => s.settings.charts) as Partial<ChartSettings> | undefined
  const setSetting = useTree((s) => s.setSetting)
  const person = focusPerson(tree, useUi((s) => s.focusId))
  if (!person) return <NoPeople />

  const settings = { ...DEFAULTS, ...saved }
  const set = (change: Partial<ChartSettings>) => setSetting('charts', { ...settings, ...change })
  const tabs = (
    <div role="group" aria-label="Chart type" className="bg-page border-line flex rounded-lg border p-0.5">
      {Object.entries(TYPES).map(([type, name]) => (
        <button
          key={type}
          type="button"
          aria-pressed={settings.type === type}
          onClick={() => set({ type: type as ChartSettings['type'] })}
          className="aria-pressed:bg-accent aria-pressed:text-accent-ink hover:bg-hover h-7 rounded-md px-2.5 text-xs font-medium transition"
        >
          {name}
        </button>
      ))}
    </div>
  )
  const Chart = { pedigree: Pedigree, descendants: Descendants, fan: Fan, family: Family }[settings.type]
  return <Chart tree={tree} person={person} settings={settings} set={set} tabs={tabs} />
}

function Pedigree({ tree, person, settings, set, tabs }: ChartProps) {
  const { pedigreeLimit: limit, pedigreeDirection: direction } = settings
  const layout = useMemo(
    () => layoutHourglass(tree, person.id, { up: toCount(limit), down: 0, direction, partners: false }),
    [tree.persons, tree.unions, person.id, limit, direction]
  )
  return (
    <CardChart
      // A new chart, not a moved one, so that it opens at a sensible size.
      key={direction}
      layout={layout}
      centreKey={person.id}
      label={`Pedigree of ${fullName(person)}`}
      anchor={direction === 'down' ? [0.5, 0.75] : [0.15, 0.5]}
    >
      <ChartPanel name={fullName(person)}>
        {tabs}
        <Choice label="Generations" options={LIMITS} value={limit} onValue={(value) => set({ pedigreeLimit: value })} />
        <Choice
          label="Runs"
          options={[['left', 'Across'], ['down', 'Upwards']]}
          value={direction}
          onValue={(value) => set({ pedigreeDirection: value as Direction })}
        />
      </ChartPanel>
    </CardChart>
  )
}

function Descendants({ tree, person, settings, set, tabs }: ChartProps) {
  const { descendantLimit: limit, descendantDirection: direction } = settings
  const layout = useMemo(
    () => layoutHourglass(tree, person.id, { up: 0, down: toCount(limit), direction }),
    [tree.persons, tree.unions, person.id, limit, direction]
  )
  return (
    <CardChart
      key={direction}
      layout={layout}
      centreKey={person.id}
      label={`Descendants of ${fullName(person)}`}
      anchor={direction === 'down' ? [0.5, 0.25] : [0.15, 0.5]}
    >
      <ChartPanel name={fullName(person)}>
        {tabs}
        <Choice label="Generations" options={LIMITS} value={limit} onValue={(value) => set({ descendantLimit: value })} />
        <Choice
          label="Runs"
          options={[['down', 'Downwards'], ['right', 'Across']]}
          value={direction}
          onValue={(value) => set({ descendantDirection: value as Direction })}
        />
      </ChartPanel>
    </CardChart>
  )
}

function Fan({ tree, person, settings, set, tabs }: ChartProps) {
  const { fanLimit: limit, fanSweep: sweep } = settings
  const layout = useMemo(
    () => layoutFan(tree, person.id, { generations: Number(limit), sweep: Number(sweep) }),
    [tree.persons, tree.unions, person.id, limit, sweep]
  )
  return (
    <FanChart key={sweep} layout={layout} person={person} label={`Fan chart of ${fullName(person)}`}>
      <ChartPanel name={fullName(person)}>
        {tabs}
        <Choice label="Generations" options={['2', '3', '4', '5', '6', '7', '8']} value={limit} onValue={(value) => set({ fanLimit: value })} />
        <Choice
          label="Shape"
          options={[['180', 'Half circle'], ['270', 'Three quarters'], ['360', 'Full circle']]}
          value={sweep}
          onValue={(value) => set({ fanSweep: value })}
        />
      </ChartPanel>
    </FanChart>
  )
}

function Family({ tree, person, tabs }: ChartProps) {
  const [chosen, setChosen] = useState<Id | undefined>()
  const sets = parentUnions(tree, person.id)
  const parents = sets.find((u) => u.id === chosen) ?? mainParents(tree, person.id)
  const layout = useMemo(
    () => layoutFamily(tree, person.id, parents?.id),
    [tree.persons, tree.unions, person.id, parents?.id]
  )
  const names = (ids: Id[]) =>
    ids.map((id) => tree.persons[id]).filter((p) => p !== undefined).map(fullName).join(' and ') || 'Not known'
  return (
    <CardChart layout={layout} centreKey={person.id} label={`Family of ${fullName(person)}`}>
      <ChartPanel name={fullName(person)}>
        {tabs}
        {sets.length > 1 && (
          <Choice
            label="Parents"
            options={sets.map((u): [string, string] => [u.id, names(u.partnerIds)])}
            value={parents?.id ?? ''}
            onValue={setChosen}
          />
        )}
      </ChartPanel>
    </CardChart>
  )
}
