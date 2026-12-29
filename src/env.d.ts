import type { DesktopApi } from './core/api'

declare global {
  interface Window {
    desktop: DesktopApi
  }
}
