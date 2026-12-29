import { X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Avatar, mediaUrl } from '../components/Avatar'
import { Button } from '../components/ui'
import { isLiving } from '../core/dates/living'
import { findRelationships } from '../core/kinship/relationship'
import { fullName } from '../core/model/edits'
import { childrenOf, lifespan, parentUnions, partnerIn, partnerUnions } from '../core/model/family'
import { eventTitle, STATUS_NAMES } from '../core/model/labels'
import type { Id, Media, Person } from '../core/model/types'
import { useTree } from '../store/tree'
import { useUi } from '../store/ui'

/** Everything shared about one person. */
export function PersonPanel({ person, me }: { person: Person; me: Id | null }) {
  const tree = useTree((s) => s.history.tree)
  const { closeMenu, focusOn } = useUi()
  const [photo, setPhoto] = useState<Media | null>(null)
  const relation = useMemo(() => (me && me !== person.id ? findRelationships(tree, me, person.id)[0]?.label : undefined), [tree, me, person.id])
  const people = (ids: (Id | undefined)[]) => ids.map((id) => (id ? tree.persons[id] : undefined)).filter((p) => p !== undefined)
  const photos = person.mediaIds.map((id) => tree.media[id]).filter((m) => m !== undefined)
  const sources = [...new Set(person.citations.map((c) => c.sourceId))].map((id) => tree.sources[id]).filter((s) => s !== undefined)
  const hidden = isLiving(person) && person.events.length === 0 && photos.length === 0

  return (
    <aside
      aria-label={fullName(person)}
      className="bg-panel border-line animate-appear absolute inset-x-0 bottom-0 z-10 flex max-h-[65%] flex-col gap-5 overflow-y-auto rounded-t-2xl border p-5 shadow-2xl md:inset-x-auto md:top-0 md:right-0 md:max-h-none md:w-96 md:rounded-none"
    >
      <header className="flex items-center gap-3">
        <Avatar person={person} size={56} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg leading-tight font-semibold">{fullName(person)}</h2>
          <p className="text-muted">{lifespan(person)}</p>
          {me === person.id && <p className="text-accent font-medium">This is you</p>}
          {relation && <p className="text-accent font-medium">Your {relation}</p>}
        </div>
        <Button look="quiet" aria-label="Close" className="self-start" onClick={closeMenu}>
          <X size={18} />
        </Button>
      </header>
      <Button
        onClick={() => {
          focusOn(person.id)
          closeMenu()
        }}
      >
        Show the tree around {person.firstName || 'this person'}
      </Button>
      {hidden && <p className="text-muted">Details of living people are private.</p>}
      {person.nicknames.length + person.alternateNames.length > 0 && (
        <p>
          <span className="text-muted">Also known as</span> {[...person.nicknames, ...person.alternateNames].join(', ')}
        </p>
      )}
      {person.events.length > 0 && (
        <Section title="Life">
          <ul className="flex flex-col gap-2.5">
            {person.events.map((event) => (
              <li key={event.id}>
                <span className="font-medium">{eventTitle(event)}</span>
                <span className="text-muted block">{[event.type !== 'custom' && event.label, event.date, event.place].filter(Boolean).join(' · ')}</span>
                {event.notes && <span className="block whitespace-pre-line">{event.notes}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <People title="Parents" people={people(parentUnions(tree, person.id).flatMap((u) => u.partnerIds))} />
      {partnerUnions(tree, person.id).map((union) => {
        const about = [union.status !== 'unknown' && STATUS_NAMES[union.status], union.marriageDate && `married ${union.marriageDate}`, union.marriagePlace, union.endDate && `ended ${union.endDate}`]
        return (
          <div key={union.id} className="flex flex-col gap-3">
            <People title="Partner" people={people([partnerIn(union, person.id)])} note={about.filter(Boolean).join(' · ')} />
            <People title="Children" people={childrenOf(tree, union)} />
          </div>
        )
      })}
      {person.biography && (
        <Section title="Life story">
          <p className="whitespace-pre-line">{person.biography}</p>
        </Section>
      )}
      {photos.length > 0 && (
        <Section title="Photos">
          <div className="grid grid-cols-3 gap-2">
            {photos.map((media) => (
              <button key={media.id} type="button" aria-label={media.title || 'Photo'} onClick={() => setPhoto(media)} className="aspect-square overflow-hidden rounded-lg">
                <img src={mediaUrl(media)} alt="" className="size-full object-cover" />
              </button>
            ))}
          </div>
        </Section>
      )}
      {sources.length > 0 && (
        <Section title="Sources">
          <ul className="flex list-disc flex-col gap-1 pl-4">
            {sources.map(({ id, title, url }) => (
              <li key={id} className="break-words">
                {/^https?:\/\//i.test(url) ? (
                  <a href={url} target="_blank" rel="noopener noreferrer" className="text-accent underline">
                    {title || url}
                  </a>
                ) : (
                  title
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {photo && (
        <button type="button" aria-label="Close photo" onClick={() => setPhoto(null)} className="fixed inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/85 p-4 text-white">
          <img src={mediaUrl(photo)} alt={photo.title} className="max-h-[85%] max-w-full object-contain" />
          <span>{[photo.title, photo.date].filter(Boolean).join(', ')}</span>
          {photo.notes && <span className="max-w-lg text-sm">{photo.notes}</span>}
        </button>
      )}
    </aside>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 font-semibold">{title}</h3>
      {children}
    </section>
  )
}

function People({ title, people, note }: { title: string; people: Person[]; note?: string }) {
  const openMenu = useUi((s) => s.openMenu)
  if (people.length === 0 && !note) return null
  return (
    <Section title={title}>
      <ul className="-mx-2">
        {people.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => openMenu(p.id, 0, 0)} className="hover:bg-hover flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left">
              <Avatar person={p} size={30} />
              <span className="min-w-0">
                <span className="block truncate font-medium">{fullName(p)}</span>
                <span className="text-muted block text-xs">{lifespan(p)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {note && <p className="text-muted">{note}</p>}
    </Section>
  )
}
