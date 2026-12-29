import { FileText } from 'lucide-react'
import type { Media, Person } from '../core/model/types'
import { useTree } from '../store/tree'

/** On a shared page the photo itself stands in place of the file name. */
export const mediaUrl = (media: Media) => (media.fileName.startsWith('data:') ? media.fileName : `media://file/${media.fileName}`)
export const isImage = (media: Media) => media.mimeType.startsWith('image/')

const TINT = { male: 'bg-male', female: 'bg-female', other: 'bg-neutral', unknown: 'bg-neutral' }

export function Avatar({ person, size = 36 }: { person: Person; size?: number }) {
  const photo = useTree((s) =>
    person.profileMediaId ? s.history.tree.media[person.profileMediaId] : undefined
  )
  const initials = [person.firstName, person.lastName].map((n) => n.trim()[0] ?? '').join('')
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold ${TINT[person.gender]}`}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {photo ? <img src={mediaUrl(photo)} alt="" className="size-full object-cover" /> : initials || '?'}
    </span>
  )
}

export function Thumbnail({ media }: { media: Media }) {
  if (isImage(media)) {
    return <img src={mediaUrl(media)} alt="" loading="lazy" className="size-full object-cover" />
  }
  return (
    <span className="bg-hover text-muted flex size-full items-center justify-center">
      <FileText size={28} />
    </span>
  )
}
