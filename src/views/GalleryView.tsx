import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Thumbnail, isImage } from '../components/Avatar'
import { ChartPanel, Choice } from '../components/chart/ChartPanel'
import { MediaDialog } from '../components/MediaDialog'
import { Button } from '../components/ui'
import { fullName } from '../core/model/edits'
import type { Id } from '../core/model/types'
import { simplify } from '../core/search'
import { pickMedia } from '../store/media'
import { useTree } from '../store/tree'

const FILTERS = ['Everything', 'Photos', 'Documents', 'Not linked to anyone']

export function GalleryView() {
  const tree = useTree((s) => s.history.tree)
  const [filter, setFilter] = useState(FILTERS[0]!)
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<Id | null>(null)

  const all = useMemo(() => {
    const people = new Map<Id, string[]>()
    for (const person of Object.values(tree.persons)) {
      for (const id of person.mediaIds) people.set(id, [...(people.get(id) ?? []), fullName(person)])
    }
    return Object.values(tree.media).map((media) => ({ media, people: people.get(media.id) ?? [] }))
  }, [tree.persons, tree.media])

  const words = simplify(query).split(/\s+/).filter(Boolean)
  const shown = all.filter(({ media, people }) => {
    if (filter === 'Photos' && !isImage(media)) return false
    if (filter === 'Documents' && isImage(media)) return false
    if (filter === 'Not linked to anyone' && people.length > 0) return false
    const text = simplify([media.title, media.originalName, media.date, media.notes, ...people].join(' '))
    return words.every((word) => text.includes(word))
  })
  const open = openId ? tree.media[openId] : undefined

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="mb-5 flex items-center justify-between gap-4">
        <ChartPanel name="Media gallery">
          <Choice label="Show" options={FILTERS} value={filter} onValue={setFilter} />
          <input
            aria-label="Filter by name or title"
            placeholder="Filter by name or title"
            className="border-line bg-page h-7 w-48 rounded-md border px-2 text-xs outline-none"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <span className="text-muted text-xs">
            {shown.length} of {all.length}
          </span>
        </ChartPanel>
        <Button onClick={() => void pickMedia()}>
          <Plus size={15} /> Add files
        </Button>
      </div>
      {all.length === 0 && <p className="text-muted px-1">No photos or documents yet. Add them here or on anyone’s profile.</p>}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-4">
        {shown.map(({ media, people }) => (
          <li key={media.id}>
            <button type="button" className="bg-panel w-full overflow-hidden rounded-xl text-left shadow-sm transition hover:shadow-md" onClick={() => setOpenId(media.id)}>
              <span className="block aspect-square">
                <Thumbnail media={media} />
              </span>
              <span className="block px-3 py-2">
                <span className="block truncate font-medium">{media.title || media.originalName}</span>
                <span className="text-muted block truncate text-xs">{people.join(', ') || 'Not linked to anyone'}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open && <MediaDialog media={open} onClose={() => setOpenId(null)} />}
    </div>
  )
}
