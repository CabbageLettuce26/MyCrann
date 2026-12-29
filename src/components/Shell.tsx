import {
  Calculator, ChartNetwork, Clock, CopyCheck, Images, Moon, Plus, Printer, Redo2, Settings, Share2, Sun, TreeDeciduous,
  Undo2, UserRound, Users, type LucideIcon
} from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { useTree } from '../store/tree'
import { useUi, type View } from '../store/ui'
import { GlobalSearch } from './GlobalSearch'
import { Button } from './ui'

const ITEMS: { name: string; icon: LucideIcon; view: View }[] = [
  { name: 'People', icon: Users, view: 'people' },
  { name: 'Person Profile', icon: UserRound, view: 'profile' },
  { name: 'Interactive Tree', icon: TreeDeciduous, view: 'tree' },
  { name: 'Charts', icon: ChartNetwork, view: 'charts' },
  { name: 'Relationships', icon: Calculator, view: 'relationship' },
  { name: 'Timeline', icon: Clock, view: 'timeline' },
  { name: 'Media Gallery', icon: Images, view: 'gallery' },
  { name: 'Duplicates', icon: CopyCheck, view: 'duplicates' },
  { name: 'Reports & Export', icon: Printer, view: 'reports' },
  { name: 'Share Tree', icon: Share2, view: 'share' },
  { name: 'Settings', icon: Settings, view: 'settings' }
]

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>
      <Messages />
    </div>
  )
}

function Sidebar() {
  const { view, show } = useUi()
  const treeName = useTree((s) => s.history.tree.info.tree.name)
  return (
    <nav aria-label="Main" className="bg-side border-line flex w-60 shrink-0 flex-col gap-0.5 border-r p-3">
      <p className="truncate px-3 pt-2 pb-4 text-base font-semibold" title={treeName}>
        {treeName}
      </p>
      {ITEMS.map(({ name, icon: Icon, view: target }) => (
        <button
          key={name}
          type="button"
          aria-current={target === view ? 'page' : undefined}
          onClick={() => show(target)}
          className="aria-[current=page]:bg-accent aria-[current=page]:text-accent-ink not-aria-[current=page]:hover:bg-hover flex h-9 items-center gap-3 rounded-lg px-3 text-left font-medium transition"
        >
          <Icon size={17} />
          <span className="flex-1 whitespace-nowrap">{name}</span>
        </button>
      ))}
    </nav>
  )
}

function TopBar() {
  const { history, saveState, undo, redo, setSetting } = useTree()
  const add = useUi((s) => s.add)
  const undoLabel = history.undo.at(-1)?.label
  const redoLabel = history.redo.at(-1)?.label
  const toggleTheme = () => {
    const dark = matchMedia('(prefers-color-scheme: dark)').matches
    setSetting('theme', dark ? 'light' : 'dark')
  }
  return (
    <header className="border-line flex items-center gap-2 border-b px-5 py-3">
      <GlobalSearch />
      <span
        role="status"
        className={`mr-1 ml-auto text-xs whitespace-nowrap ${saveState === 'error' ? 'text-danger' : 'text-muted'}`}
      >
        {{ saved: 'All changes saved', saving: 'Saving…', error: 'Not saved' }[saveState]}
      </span>
      <Button look="quiet" aria-label="Undo" title={undoLabel ? `Undo: ${undoLabel}` : 'Undo'} disabled={!undoLabel} onClick={undo}>
        <Undo2 size={18} />
      </Button>
      <Button look="quiet" aria-label="Redo" title={redoLabel ? `Redo: ${redoLabel}` : 'Redo'} disabled={!redoLabel} onClick={redo}>
        <Redo2 size={18} />
      </Button>
      <Button look="quiet" aria-label="Switch light or dark" title="Switch light or dark" onClick={toggleTheme}>
        <Sun size={18} className="hidden dark:block" />
        <Moon size={18} className="dark:hidden" />
      </Button>
      <Button look="primary" onClick={() => add({ kind: 'person' })}>
        <Plus size={16} /> Add person
      </Button>
    </header>
  )
}

function Messages() {
  const { error, notice, toast, undo, dismiss } = useTree()
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => useTree.setState({ toast: null }), 8000)
    return () => clearTimeout(timer)
  }, [toast])
  const message = error ?? notice ?? toast
  if (!message) return null
  return (
    <div
      // As a popover it sits above any open dialog. It is high enough to clear the chart buttons.
      ref={(element) => {
        if (element && !element.matches(':popover-open')) element.showPopover()
      }}
      popover="manual"
      role={error || notice ? 'alert' : 'status'}
      className="bg-ink text-page animate-appear inset-auto right-4 bottom-20 m-0 max-w-md rounded-xl py-2.5 pr-3 pl-4 shadow-xl"
    >
      <div className="flex items-center gap-4">
        <span>{message}</span>
        <button type="button" className="font-semibold underline" onClick={!error && !notice ? undo : dismiss}>
          {!error && !notice ? 'Undo' : 'Dismiss'}
        </button>
      </div>
    </div>
  )
}
