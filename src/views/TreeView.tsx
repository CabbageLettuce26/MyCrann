import { useMemo } from 'react'
import { CardChart } from '../components/chart/CardChart'
import { ChartPanel, Choice, LIMITS, toCount } from '../components/chart/ChartPanel'
import { layoutHourglass } from '../core/layout/cards'
import { fullName } from '../core/model/edits'
import { useTree } from '../store/tree'
import { focusPerson, useUi } from '../store/ui'
import { NoPeople } from './NoPeople'

export function TreeView() {
  const tree = useTree((s) => s.history.tree)
  const saved = useTree((s) => s.settings.hourglass) as { up: string; down: string } | undefined
  const setSetting = useTree((s) => s.setSetting)
  const focusId = useUi((s) => s.focusId)
  const person = focusPerson(tree, focusId)
  const { up, down } = saved ?? { up: '4', down: '4' }
  const id = person?.id
  const layout = useMemo(
    () => (id ? layoutHourglass(tree, id, { up: toCount(up), down: toCount(down) }) : null),
    [tree.persons, tree.unions, id, up, down]
  )
  if (!person || !layout) return <NoPeople />

  return (
    <CardChart layout={layout} centreKey={person.id} label={`Family tree of ${fullName(person)}`}>
      <ChartPanel name={fullName(person)}>
        <Choice label="Ancestors" options={LIMITS} value={up} onValue={(value) => setSetting('hourglass', { up: value, down })} />
        <Choice label="Descendants" options={LIMITS} value={down} onValue={(value) => setSetting('hourglass', { up, down: value })} />
      </ChartPanel>
    </CardChart>
  )
}
