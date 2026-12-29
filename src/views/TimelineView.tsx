import { Baby, Briefcase, Church, Flower2, GraduationCap, Heart, HeartCrack, House, Medal, Ship, Star, type LucideIcon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { ChartPanel, Choice } from '../components/chart/ChartPanel'
import { fullName } from '../core/model/edits'
import type { Id } from '../core/model/types'
import { personTimeline, treeTimeline, type TimelineEntry } from '../core/timeline'
import { useTree } from '../store/tree'
import { focusPerson, useUi } from '../store/ui'
import { NoPeople } from './NoPeople'

const ICONS: Record<TimelineEntry['type'], LucideIcon> = {
  birth: Baby,
  christening: Church,
  death: Flower2,
  burial: Flower2,
  occupation: Briefcase,
  residence: House,
  education: GraduationCap,
  immigration: Ship,
  military: Medal,
  custom: Star,
  marriage: Heart,
  ending: HeartCrack
}

const GROUPS: Record<string, TimelineEntry['type'][] | null> = {
  Everything: null,
  Births: ['birth', 'christening'],
  Marriages: ['marriage', 'ending'],
  Deaths: ['death', 'burial'],
  'Other events': ['occupation', 'residence', 'education', 'immigration', 'military', 'custom']
}

export function TimelineView() {
  const tree = useTree((s) => s.history.tree)
  const { focusId, openMenu, openPerson } = useUi()
  const [scope, setScope] = useState('person')
  const [group, setGroup] = useState('Everything')
  const person = focusPerson(tree, focusId)
  const entries = useMemo(
    () => (scope === 'tree' ? treeTimeline(tree) : person ? personTimeline(tree, person.id) : []),
    [tree.persons, tree.unions, scope, person?.id]
  )
  const types = GROUPS[group]
  const decades = useMemo(() => {
    const map = new Map<string, TimelineEntry[]>()
    for (const entry of entries) {
      if (types && !types.includes(entry.type)) continue
      const decade = entry.year === null ? 'No date' : `${Math.floor(entry.year / 10) * 10}s`
      map.set(decade, [...(map.get(decade) ?? []), entry])
    }
    return [...map]
  }, [entries, types])
  if (!person) return <NoPeople />

  const open = (ids: Id[]) => {
    const id = ids.find((i) => i !== person.id) ?? ids[0]
    if (id) openPerson(id)
  }

  return (
    <div className="mx-auto max-w-3xl p-6">
      <div className="sticky top-4 z-10 mb-6">
        <ChartPanel name={scope === 'tree' ? 'Whole tree' : fullName(person)}>
          <Choice label="Show" options={[['person', 'This person and close family'], ['tree', 'Whole tree']]} value={scope} onValue={setScope} />
          <Choice label="Events" options={Object.keys(GROUPS)} value={group} onValue={setGroup} />
        </ChartPanel>
      </div>
      {decades.length === 0 && <p className="text-muted px-1">No events to show. Add dates and life events on the profile page.</p>}
      {decades.map(([decade, list]) => (
        <section key={decade} aria-label={decade} className="mb-6 [contain-intrinsic-size:auto_300px] [content-visibility:auto]">
          <h2 className="text-accent mb-2 text-lg font-semibold">{decade}</h2>
          <ol className="border-line ml-4 border-l-2">
            {list.map((entry) => {
              const Icon = ICONS[entry.type]
              return (
                <li key={entry.key} className="relative pb-1 pl-8">
                  <span className="bg-panel border-line text-accent absolute top-1.5 -left-[17px] flex size-8 items-center justify-center rounded-full border">
                    <Icon size={15} />
                  </span>
                  <button
                    type="button"
                    className="hover:bg-hover w-full rounded-lg px-3 py-2 text-left transition"
                    onClick={() => open(entry.personIds)}
                    onContextMenu={(event) => {
                      event.preventDefault()
                      if (entry.personIds[0]) openMenu(entry.personIds[0], event.clientX, event.clientY)
                    }}
                  >
                    <span className="block font-medium">{entry.title}</span>
                    <span className="text-muted block text-xs">
                      {[entry.date || 'Date unknown', entry.place, entry.age !== null && entry.age > 0 && `about age ${entry.age}`].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
    </div>
  )
}
