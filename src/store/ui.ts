import { create } from 'zustand'
import type { Id, Person, Tree } from '../core/model/types'
import { useTree } from './tree'

const VIEWS = ['people', 'profile', 'tree', 'charts', 'relationship', 'timeline', 'gallery', 'duplicates', 'reports', 'share', 'settings'] as const
export type View = (typeof VIEWS)[number]

/** What the "add someone" form is for. 'person' adds them with no links. */
export type Adding =
  | { kind: 'person' }
  | { kind: 'parent' | 'spouse' | 'child' | 'sibling'; personId: Id; unionId?: Id }

export interface PersonMenuState {
  personId: Id
  x: number
  y: number
}

interface UiState {
  view: View
  focusId: Id | null
  adding: Adding | null
  menu: PersonMenuState | null
  /** The two people in the relationship calculator. */
  compare: { a: Id | null; b: Id | null } | null
  /** Goes back to where the user was when the app last closed. */
  restore(): void
  show(view: View): void
  openPerson(id: Id): void
  /** Redraws the open chart around this person, or opens the tree. */
  focusOn(id: Id): void
  /** Goes to a search result without leaving a chart if one is open. */
  jumpTo(id: Id): void
  add(adding: Adding | null): void
  setCompare(compare: UiState['compare']): void
  /** Opens the calculator with the home person and this one. */
  calculate(id: Id): void
  openMenu(personId: Id, x: number, y: number): void
  closeMenu(): void
}

export const useUi = create<UiState>((set, get) => {
  const go = (place: { view?: View; focusId?: Id }) => {
    set(place)
    const { view, focusId } = get()
    useTree.getState().setSetting('place', { view, focusId })
  }
  return {
    view: 'people',
    focusId: null,
    adding: null,
    menu: null,
    compare: null,
    restore() {
      const { settings } = useTree.getState()
      const place = settings.place as { view?: View; focusId?: Id | null } | undefined
      set({
        view: place?.view && VIEWS.includes(place.view) ? place.view : 'people',
        focusId: place?.focusId ?? null
      })
    },
    show: (view) => go({ view }),
    openPerson: (id) => go({ view: 'profile', focusId: id }),
    focusOn: (id) => go({ view: get().view === 'charts' ? 'charts' : 'tree', focusId: id }),
    jumpTo: (id) => go({ view: ['tree', 'charts'].includes(get().view) ? get().view : 'profile', focusId: id }),
    add: (adding) => set({ adding }),
    setCompare: (compare) => set({ compare }),
    calculate(id) {
      const homeId = useTree.getState().history.tree.info.tree.homePersonId
      // For the home person there is nobody to compare with yet.
      set({ compare: homeId === id ? { a: id, b: null } : { a: homeId, b: id } })
      go({ view: 'relationship' })
    },
    openMenu: (personId, x, y) => set({ menu: { personId, x, y } }),
    closeMenu: () => set({ menu: null })
  }
})

/** The person in focus, falling back to the home person if they have been deleted. */
export function focusPerson(tree: Tree, focusId: Id | null): Person | undefined {
  const homeId = tree.info.tree.homePersonId
  return (
    (focusId ? tree.persons[focusId] : undefined) ??
    (homeId ? tree.persons[homeId] : undefined) ??
    Object.values(tree.persons)[0]
  )
}
