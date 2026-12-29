import { ChartNetwork, TreeDeciduous } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PersonSearch } from '../components/PersonSearch'
import { Button, TextField } from '../components/ui'
import { newHistory } from '../core/history/history'
import { fullName } from '../core/model/edits'
import type { Id, Tree } from '../core/model/types'
import { isLocked, unpack } from '../core/share/pack'
import { useTree } from '../store/tree'
import { useUi } from '../store/ui'
import { ChartsView } from '../views/ChartsView'
import { TreeView } from '../views/TreeView'
import { PersonPanel } from './PersonPanel'

/** The shared page: unlock, say who you are, look around. */
export function Viewer({ packed }: { packed: string }) {
  const [stage, setStage] = useState<'opening' | 'locked' | 'open' | 'failed'>(isLocked(packed) ? 'locked' : 'opening')
  const [me, setMe] = useState<Id | null>(null)
  const [started, setStarted] = useState(false)

  const open = (tree: Tree) => {
    useTree.setState({ history: newHistory(tree), status: 'ready' })
    useUi.setState({ view: 'tree', focusId: tree.info.tree.homePersonId })
    document.title = tree.info.tree.name
    setStage('open')
  }
  useEffect(() => {
    if (stage === 'opening') unpack(packed).then((tree) => open(tree!), () => setStage('failed'))
  }, [])

  if (stage === 'opening') return <Middle>Opening…</Middle>
  if (stage === 'failed') return <Middle>This page could not be opened. Try an up-to-date browser.</Middle>
  if (stage === 'locked') return <Locked packed={packed} onOpen={open} />

  const start = (id: Id | null) => {
    setMe(id)
    if (id) useUi.setState({ focusId: id })
    useUi.getState().closeMenu()
    setStarted(true)
  }
  return started ? <Tree me={me} onMe={start} /> : <Welcome onStart={start} />
}

function Middle({ children }: { children: React.ReactNode }) {
  return <main className="flex h-dvh flex-col items-center justify-center gap-4 p-6 text-center">{children}</main>
}

function Locked({ packed, onOpen }: { packed: string; onOpen: (tree: Tree) => void }) {
  const [password, setPassword] = useState('')
  const [state, setState] = useState<'ready' | 'checking' | 'wrong' | 'failed'>('ready')
  const submit = async () => {
    setState('checking')
    try {
      const tree = await unpack(packed, password)
      if (tree) onOpen(tree)
      else setState('wrong')
    } catch {
      setState('failed')
    }
  }
  return (
    <Middle>
      <h1 className="text-2xl font-semibold">This family tree is locked</h1>
      <form
        className="flex w-full max-w-xs flex-col gap-3 text-left"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <TextField label="Password" type="password" autoFocus value={password} onValue={setPassword} />
        <Button look="primary" type="submit" disabled={!password || state === 'checking'}>
          {state === 'checking' ? 'Opening…' : 'Open'}
        </Button>
        <p role="alert" className="text-danger min-h-5 text-center">
          {state === 'wrong' && 'That password is not right.'}
          {state === 'failed' && 'This page could not be opened. Try an up-to-date browser.'}
        </p>
      </form>
    </Middle>
  )
}

function Welcome({ onStart }: { onStart: (id: Id | null) => void }) {
  const tree = useTree((s) => s.history.tree)
  return (
    // Not in the middle, so that the list of names has room below.
    <main className="flex h-dvh flex-col items-center gap-4 p-6 pt-[16vh] text-center">
      <TreeDeciduous size={44} className="text-accent" />
      <h1 className="text-3xl font-semibold text-balance">{tree.info.tree.name}</h1>
      <p className="text-muted max-w-sm">Find your name to see the tree from where you are in it.</p>
      <div className="w-full max-w-sm text-left">
        <PersonSearch label="Your name" placeholder="Type your name" onPick={(p) => onStart(p.id)} />
      </div>
      <Button look="quiet" onClick={() => onStart(null)}>
        Just look around
      </Button>
    </main>
  )
}

function Tree({ me, onMe }: { me: Id | null; onMe: (id: Id) => void }) {
  const tree = useTree((s) => s.history.tree)
  const { view, menu, show } = useUi()
  const visitor = me ? tree.persons[me] : undefined
  const tabs = [
    { name: 'Tree', view: 'tree', icon: TreeDeciduous },
    { name: 'Charts', view: 'charts', icon: ChartNetwork }
  ] as const
  return (
    <div className="flex h-dvh flex-col">
      <header className="border-line flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2.5">
        <p className="max-w-60 truncate font-semibold">{tree.info.tree.name}</p>
        <div role="group" aria-label="View" className="flex gap-1">
          {tabs.map(({ name, view: target, icon: Icon }) => (
            <button
              key={target}
              type="button"
              aria-pressed={view === target}
              onClick={() => show(target)}
              className="aria-pressed:bg-accent aria-pressed:text-accent-ink not-aria-pressed:hover:bg-hover flex h-9 items-center gap-1.5 rounded-lg px-3 font-medium transition"
            >
              <Icon size={16} /> {name}
            </button>
          ))}
        </div>
        <div className="flex min-w-56 flex-1 items-center gap-3 sm:justify-end">
          {visitor && <p className="text-muted hidden truncate text-xs md:block">You are {fullName(visitor)}</p>}
          <div className="w-full sm:max-w-72">
            <PersonSearch label="Your name" placeholder={visitor ? 'See it as someone else' : 'Type your name'} onPick={(p) => onMe(p.id)} />
          </div>
        </div>
      </header>
      <div className="relative min-h-0 flex-1">
        <main className="h-full">{view === 'charts' ? <ChartsView /> : <TreeView />}</main>
        {menu && tree.persons[menu.personId] && <PersonPanel key={menu.personId} person={tree.persons[menu.personId]!} me={me} />}
      </div>
    </div>
  )
}
