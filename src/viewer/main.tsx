import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { DesktopApi } from '../core/api'
import { Viewer } from './Viewer'
import '../styles.css'

// The charts remember their settings by saving them. Here that lasts until the page is closed.
window.desktop = { saveSetting: async () => undefined } as Partial<DesktopApi> as DesktopApi

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Viewer packed={document.getElementById('tree')!.textContent!} />
  </StrictMode>
)
