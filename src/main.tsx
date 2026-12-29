import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { saveNow, useTree } from './store/tree'
import { useUi } from './store/ui'
import './styles.css'

window.desktop.onClosing(async () => {
  if (document.querySelector('dialog[open]')) {
    useTree.setState({ error: 'Save or cancel the open form before closing MyCrann.' })
    return 'stay'
  }
  // Leaving a text box is what commits it, so do that before the last save.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  if (useTree.getState().status !== 'ready') return 'saved'
  return (await saveNow()) ? 'saved' : 'failed'
})

void useTree
  .getState()
  .load()
  .then(() => useUi.getState().restore())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
