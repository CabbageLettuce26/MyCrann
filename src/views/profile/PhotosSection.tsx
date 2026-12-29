import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Thumbnail } from '../../components/Avatar'
import { MediaDialog } from '../../components/MediaDialog'
import { Button, Card } from '../../components/ui'
import type { Id, Person } from '../../core/model/types'
import { pickMedia } from '../../store/media'
import { useTree } from '../../store/tree'

export function PhotosSection({ person }: { person: Person }) {
  const media = useTree((s) => s.history.tree.media)
  const [openId, setOpenId] = useState<Id | null>(null)
  const items = person.mediaIds.map((id) => media[id]).filter((m) => m !== undefined)
  const open = openId ? media[openId] : undefined
  return (
    <Card
      title="Photos and documents"
      action={
        <Button onClick={() => void pickMedia(person)}>
          <Plus size={14} /> Add
        </Button>
      }
    >
      {items.length === 0 && <p className="text-muted">Copies are kept with your tree, so the originals can be moved safely.</p>}
      <div className="grid grid-cols-3 gap-2">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            title={item.title}
            aria-label={item.title || item.originalName}
            className="aspect-square overflow-hidden rounded-lg transition hover:opacity-85"
            onClick={() => setOpenId(item.id)}
          >
            <Thumbnail media={item} />
          </button>
        ))}
      </div>
      {open && <MediaDialog person={person} media={open} onClose={() => setOpenId(null)} />}
    </Card>
  )
}
