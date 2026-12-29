import { ExternalLink, Plus } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, FormDialog, Select, TextArea, TextField } from '../../components/ui'
import { deleteCitation, fullName, newId, saveCitation } from '../../core/model/edits'
import { partnerIn, partnerUnions } from '../../core/model/family'
import { eventTitle } from '../../core/model/labels'
import type { Citation, Person, Source, Tree } from '../../core/model/types'
import { useTree } from '../../store/tree'

const GENERAL = 'general'
const NEW_SOURCE = 'new'

/** Everything a source can prove about this person. */
function provable(tree: Tree, person: Person): [string, string][] {
  return [
    [GENERAL, 'This person in general'],
    ...person.events.map((e): [string, string] => [e.id, [eventTitle(e), e.date].filter(Boolean).join(', ')]),
    ...partnerUnions(tree, person.id).flatMap((union): [string, string][] => {
      const partner = tree.persons[partnerIn(union, person.id) ?? '']
      return partner ? [[union.id, `Relationship with ${fullName(partner)}`]] : []
    })
  ]
}

export function SourcesSection({ person }: { person: Person }) {
  const tree = useTree((s) => s.history.tree)
  const [editing, setEditing] = useState<Citation | null>(null)
  const facts = new Map(provable(tree, person))
  const openLink = (url: string) =>
    window.desktop.openLink(url).catch(() => useTree.setState({ error: 'That link could not be opened.' }))

  return (
    <Card
      title="Sources"
      action={
        <Button onClick={() => setEditing({ id: newId(), sourceId: '', eventId: null, detail: '' })}>
          <Plus size={14} /> Add source
        </Button>
      }
    >
      {person.citations.length === 0 && <p className="text-muted">Certificates, census returns, registers and web pages that prove these details.</p>}
      {person.citations.map((citation) => {
        const source = tree.sources[citation.sourceId]
        if (!source) return null
        const fact = facts.get(citation.eventId ?? GENERAL) ?? facts.get(GENERAL)
        return (
          <div key={citation.id} className="hover:bg-hover -mx-2 flex items-center gap-2 rounded-lg px-2 transition">
            <button type="button" className="min-w-0 flex-1 py-2 text-left" onClick={() => setEditing(citation)}>
              <span className="block font-medium break-words">{source.title || source.url}</span>
              <span className="text-muted block text-xs break-words">{[fact, citation.detail].filter(Boolean).join(' · ')}</span>
            </button>
            {source.url && (
              <Button look="quiet" aria-label={`Open ${source.title || source.url}`} title={source.url} onClick={() => void openLink(source.url)}>
                <ExternalLink size={16} />
              </Button>
            )}
          </div>
        )
      })}
      {editing && <SourceDialog person={person} citation={editing} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function SourceDialog({ person, citation, onClose }: { person: Person; citation: Citation; onClose: () => void }) {
  const { edit, editWithToast } = useTree()
  const tree = useTree((s) => s.history.tree)
  const existing = tree.sources[citation.sourceId]
  const facts = provable(tree, person)
  const blank = (): Source => ({ id: newId(), title: '', url: '', notes: '' })
  const [source, setSource] = useState<Source>(existing ?? blank)
  const [fact, setFact] = useState(facts.some(([id]) => id === citation.eventId) ? citation.eventId! : GENERAL)
  const [detail, setDetail] = useState(citation.detail)
  const [hint, setHint] = useState('')
  const set = (fields: Partial<Source>) => setSource({ ...source, ...fields })
  const library = Object.values(tree.sources).sort((a, b) => a.title.localeCompare(b.title))
  const usedBy = Object.values(tree.persons).filter(
    (p) => p.id !== person.id && p.citations.some((c) => c.sourceId === source.id)
  ).length

  const save = () => {
    const saved = { ...source, title: source.title.trim(), url: tidyUrl(source.url), notes: source.notes.trim() }
    if (!saved.title && !saved.url) {
      setHint('Give the source a title or a web link.')
      return false
    }
    return edit(`Edit source for ${fullName(person)}`, (t) =>
      saveCitation(t, person.id, { ...citation, eventId: fact === GENERAL ? null : fact, detail: detail.trim() }, saved)
    )
  }

  return (
    <FormDialog
      title={existing ? 'Edit source' : 'Add source'}
      onClose={onClose}
      onSave={save}
      extra={
        existing && (
          <Button
            look="danger"
            onClick={() => {
              editWithToast(`Removed a source from ${fullName(person)}`, (t) => deleteCitation(t, person.id, citation.id))
              onClose()
            }}
          >
            Remove
          </Button>
        )
      }
    >
      {!existing && library.length > 0 && (
        <Select
          label="Source"
          value={tree.sources[source.id] ? source.id : NEW_SOURCE}
          onValue={(id) => setSource(tree.sources[id] ?? blank())}
          options={[[NEW_SOURCE, 'New source'], ...library.map((s): [string, string] => [s.id, s.title || s.url])]}
        />
      )}
      <TextField label="Title" autoFocus placeholder="1911 census, Dublin" value={source.title} onValue={(title) => set({ title })} />
      <TextField label="Web link" placeholder="https://" value={source.url} onValue={(url) => set({ url })} />
      <Select label="What it proves" value={fact} onValue={setFact} options={facts} />
      <TextField label="Page, entry or image number" value={detail} onValue={setDetail} />
      <TextArea label="Notes" value={source.notes} onValue={(notes) => set({ notes })} />
      {usedBy > 0 && (
        <p className="text-muted text-xs">
          Also used by {usedBy} other {usedBy === 1 ? 'person' : 'people'}. Changing the title, link or notes changes it for them too.
        </p>
      )}
      {hint && <p className="text-danger">{hint}</p>}
    </FormDialog>
  )
}

function tidyUrl(url: string): string {
  const text = url.trim()
  return text && !/^[a-z]+:/i.test(text) ? `https://${text}` : text
}
