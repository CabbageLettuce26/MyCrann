import { useEffect } from 'react'
import { PersonMenu } from './components/PersonMenu'
import { TransferDialogs } from './components/TransferDialogs'
import { Shell } from './components/Shell'
import { useTree } from './store/tree'
import { useUi } from './store/ui'
import { ChartsView } from './views/ChartsView'
import { DuplicatesView } from './views/DuplicatesView'
import { GalleryView } from './views/GalleryView'
import { PeopleView } from './views/PeopleView'
import { RelationshipView } from './views/RelationshipView'
import { ReportsView } from './views/ReportsView'
import { SettingsView } from './views/SettingsView'
import { ShareView } from './views/ShareView'
import { TimelineView } from './views/TimelineView'
import { TreeView } from './views/TreeView'
import { ProfileView } from './views/profile/ProfileView'
import { RelativeDialog } from './views/profile/RelativeDialog'

export function App() {
  const status = useTree((s) => s.status)
  const error = useTree((s) => s.error)
  const { view, adding, menu } = useUi()
  useUndoKeys()

  if (status === 'loading') return null
  if (status === 'failed') {
    return <p className="p-10">Your tree could not be loaded: {error}</p>
  }
  return (
    <Shell>
      {view === 'people' && <PeopleView />}
      {view === 'profile' && <ProfileView />}
      {view === 'tree' && <TreeView />}
      {view === 'charts' && <ChartsView />}
      {view === 'relationship' && <RelationshipView />}
      {view === 'timeline' && <TimelineView />}
      {view === 'gallery' && <GalleryView />}
      {view === 'duplicates' && <DuplicatesView />}
      {view === 'reports' && <ReportsView />}
      {view === 'share' && <ShareView />}
      {view === 'settings' && <SettingsView />}
      {adding && <RelativeDialog key={JSON.stringify(adding)} adding={adding} />}
      <TransferDialogs />
      {menu && <PersonMenu key={`${menu.personId} ${menu.x} ${menu.y}`} menu={menu} />}
    </Shell>
  )
}

function useUndoKeys() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey) return
      // Inside a text box, Ctrl+Z belongs to the text. An open form has its own unsaved changes.
      if ((event.target as HTMLElement).closest('input, textarea, dialog')) return
      const key = event.key.toLowerCase()
      const { undo, redo } = useTree.getState()
      if (key === 'z' && !event.shiftKey) undo()
      else if (key === 'y' || (key === 'z' && event.shiftKey)) redo()
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
