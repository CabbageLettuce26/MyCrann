import { Baby, Calculator, Focus, Heart, House, UserPlus, UserRound, type LucideIcon } from 'lucide-react'
import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { fullName, setHomePerson } from '../core/model/edits'
import { useTree } from '../store/tree'
import { useUi, type PersonMenuState } from '../store/ui'

const EDGE = 8

/** The right-click menu for a person, wherever they appear. */
export function PersonMenu({ menu }: { menu: PersonMenuState }) {
  const ref = useRef<HTMLDivElement>(null)
  const person = useTree((s) => s.history.tree.persons[menu.personId])
  const isHome = useTree((s) => s.history.tree.info.tree.homePersonId === menu.personId)
  const { focusOn, openPerson, add, calculate, closeMenu } = useUi()
  const edit = useTree((s) => s.edit)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    // As a popover, Windows-style closing on Escape or a click elsewhere comes built in.
    element.showPopover()
    const { width, height } = element.getBoundingClientRect()
    element.style.left = `${Math.max(EDGE, Math.min(menu.x, innerWidth - width - EDGE))}px`
    element.style.top = `${Math.max(EDGE, Math.min(menu.y, innerHeight - height - EDGE))}px`
    element.querySelector<HTMLElement>('[role=menuitem]')?.focus()
  }, [menu])

  if (!person) return null
  const { id } = person
  const name = fullName(person)

  const items: ([name: string, icon: LucideIcon, action?: () => void] | null)[] = [
    ['Focus on Person', Focus, () => focusOn(id)],
    ['View/Edit Profile', UserRound, () => openPerson(id)],
    null,
    ['Add Parent', UserPlus, () => add({ kind: 'parent', personId: id })],
    ['Add Spouse/Partner', Heart, () => add({ kind: 'spouse', personId: id })],
    ['Add Child', Baby, () => add({ kind: 'child', personId: id })],
    null,
    ['Calculate Relationship', Calculator, () => calculate(id)],
    ['Set as Home Person', House, isHome ? undefined : () => edit(`Set ${name} as home person`, (t) => setHomePerson(t, id))]
  ]

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const buttons = [...ref.current!.querySelectorAll<HTMLElement>('[role=menuitem]:enabled')]
    const index = buttons.indexOf(document.activeElement as HTMLElement)
    buttons.at((index + step) % buttons.length)?.focus()
  }

  return (
    <div
      ref={ref}
      popover="auto"
      role="menu"
      aria-label={name}
      onKeyDown={onKeyDown}
      onToggle={(event) => {
        // A right-click elsewhere may already have opened another menu.
        if (event.newState === 'closed' && useUi.getState().menu === menu) closeMenu()
      }}
      className="bg-panel text-ink border-line inset-auto m-0 w-60 rounded-xl border p-1.5 shadow-2xl"
    >
      <p className="text-muted truncate px-2.5 pt-1 pb-1.5 text-xs font-medium">{name}</p>
      {items.map((item, index) => {
        if (!item) return <hr key={index} className="border-line my-1.5" />
        const [label, Icon, action] = item
        return (
          <button
            key={label}
            type="button"
            role="menuitem"
            disabled={!action}
            onClick={() => {
              closeMenu()
              action?.()
            }}
            className="hover:bg-hover focus:bg-hover flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left outline-none disabled:opacity-40"
          >
            <Icon size={15} />
            <span className="flex-1">{label}</span>
          </button>
        )
      })}
    </div>
  )
}
