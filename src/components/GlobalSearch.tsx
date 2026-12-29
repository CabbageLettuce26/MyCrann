import { useEffect, useRef } from 'react'
import { useUi } from '../store/ui'
import { PersonSearch } from './PersonSearch'

export function GlobalSearch() {
  const jumpTo = useUi((s) => s.jumpTo)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey || !['f', 'k'].includes(event.key.toLowerCase())) return
      if (document.querySelector('dialog[open]')) return
      event.preventDefault()
      input.current?.select()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="w-full max-w-md">
      <PersonSearch label="Search people" placeholder="Search people (Ctrl+F)" inputRef={input} onPick={(person) => jumpTo(person.id)} />
    </div>
  )
}
