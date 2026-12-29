import { Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Avatar } from '../../components/Avatar'
import { Button, Card, DateField, FormDialog, Select, TextArea, TextField } from '../../components/ui'
import { normaliseDate } from '../../core/dates/dates'
import { fullName, removeFromUnion, updateUnion } from '../../core/model/edits'
import { childrenOf, lifespan, parentUnions, partnerIn, partnerUnions } from '../../core/model/family'
import { RELATION_NAMES, STATUS_NAMES } from '../../core/model/labels'
import type { ChildRelation, Id, Person, Union } from '../../core/model/types'
import { useTree } from '../../store/tree'
import { useUi } from '../../store/ui'

export function FamilySection({ person }: { person: Person }) {
  const tree = useTree((s) => s.history.tree)
  const add = useUi((s) => s.add)
  const [editing, setEditing] = useState<Id | null>(null)
  const parents = parentUnions(tree, person.id)
  const partners = partnerUnions(tree, person.id)
  const personId = person.id

  return (
    <Card title="Family">
      <Heading
        text="Parents and siblings"
        action={
          <>
            <Button look="quiet" onClick={() => add({ kind: 'parent', personId })}>
              <Plus size={14} /> Parent
            </Button>
            <Button look="quiet" onClick={() => add({ kind: 'sibling', personId, unionId: parents[0]?.id })}>
              <Plus size={14} /> Sibling
            </Button>
          </>
        }
      />
      {parents.length === 0 && <p className="text-muted">No parents added yet.</p>}
      {parents.map((union) => (
        <FamilyGroup key={union.id} union={union} onEdit={() => setEditing(union.id)}>
          <Members people={union.partnerIds.map((id) => tree.persons[id])} />
          {union.partnerIds.length < 2 && (
            <Button look="quiet" className="text-accent" onClick={() => add({ kind: 'parent', personId, unionId: union.id })}>
              <Plus size={14} /> {union.partnerIds.length ? 'Add other parent' : 'Add parent'}
            </Button>
          )}
          <Children union={union} selfId={personId} />
        </FamilyGroup>
      ))}

      <div className="mt-6" />
      <Heading
        text="Partners and children"
        action={
          <>
            <Button look="quiet" onClick={() => add({ kind: 'spouse', personId })}>
              <Plus size={14} /> Partner
            </Button>
            <Button look="quiet" onClick={() => add({ kind: 'child', personId })}>
              <Plus size={14} /> Child
            </Button>
          </>
        }
      />
      {partners.length === 0 && <p className="text-muted">No partners or children added yet.</p>}
      {partners.map((union) => {
        const partnerId = partnerIn(union, personId)
        return (
          <FamilyGroup key={union.id} union={union} onEdit={() => setEditing(union.id)}>
            {partnerId ? (
              <Members people={[tree.persons[partnerId]]} />
            ) : (
              <p className="text-muted px-2 py-1.5">Other parent not known</p>
            )}
            <Children union={union} />
            <Button look="quiet" className="text-accent" onClick={() => add({ kind: 'child', personId, unionId: union.id })}>
              <Plus size={14} /> Add child here
            </Button>
          </FamilyGroup>
        )
      })}
      {editing && tree.unions[editing] && <UnionDialog union={tree.unions[editing]} onClose={() => setEditing(null)} />}
    </Card>
  )
}

function Heading({ text, action }: { text: string; action: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h3 className="font-semibold">{text}</h3>
      <div className="flex">{action}</div>
    </div>
  )
}

/** Married is a solid line, unmarried dotted, and separated or divorced dashed. */
export const LINE_STYLE = {
  married: 'border-solid',
  partners: 'border-dotted',
  separated: 'border-dashed',
  divorced: 'border-dashed',
  unknown: 'border-solid'
}

function FamilyGroup({ union, onEdit, children }: { union: Union; onEdit: () => void; children: ReactNode }) {
  const ended = union.status === 'divorced' || union.status === 'separated'
  const marriage = [union.marriageDate, union.marriagePlace].filter(Boolean).join(', ')
  const summary = [
    union.status !== 'unknown' && STATUS_NAMES[union.status] + (ended && union.endDate ? ` ${union.endDate}` : ''),
    marriage && (union.status === 'married' ? marriage : `Married ${marriage}`)
  ].filter(Boolean)
  return (
    <div className={`mb-3 border-l-2 pl-3 ${LINE_STYLE[union.status]} ${ended ? 'border-danger' : 'border-accent'}`}>
      <div className="flex items-center justify-between gap-2 pl-2">
        <p className="text-muted text-xs">{summary.join(' · ') || 'No marriage details yet'}</p>
        <Button look="quiet" className="text-xs" onClick={onEdit}>
          Edit family
        </Button>
      </div>
      {children}
    </div>
  )
}

function Children({ union, selfId }: { union: Union; selfId?: Id }) {
  const tree = useTree((s) => s.history.tree)
  const children = childrenOf(tree, union)
  if (children.length === 0) return null
  const relations = new Map(union.children.map((c) => [c.personId, c.relation]))
  return (
    <div className="border-line mt-1 ml-5 border-l pl-2">
      <Members people={children} selfId={selfId} relations={relations} />
    </div>
  )
}

function Members({ people, selfId, relations }: {
  people: (Person | undefined)[]
  selfId?: Id
  relations?: Map<Id, ChildRelation>
}) {
  const openPerson = useUi((s) => s.openPerson)
  return people.map((person) => {
    if (!person) return null
    const relation = relations?.get(person.id)
    const note = relation && relation !== 'biological' && relation !== 'unknown' ? ` · ${RELATION_NAMES[relation]}` : ''
    return (
      <button
        key={person.id}
        type="button"
        disabled={person.id === selfId}
        className="enabled:hover:bg-hover flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition"
        onClick={() => openPerson(person.id)}
      >
        <Avatar person={person} size={32} />
        <span className="min-w-0">
          <span className="block truncate font-medium">{fullName(person)}</span>
          <span className="text-muted block text-xs">
            {lifespan(person)}
            {note}
            {person.id === selfId && ' · This person'}
          </span>
        </span>
      </button>
    )
  })
}

function UnionDialog({ union, onClose }: { union: Union; onClose: () => void }) {
  const { edit } = useTree()
  const tree = useTree((s) => s.history.tree)
  const [draft, setDraft] = useState({
    status: union.status,
    marriageDate: union.marriageDate,
    marriagePlace: union.marriagePlace,
    endDate: union.endDate,
    notes: union.notes
  })
  const [relations, setRelations] = useState(union.children)
  const [removed, setRemoved] = useState<Id[]>([])
  const set = (fields: Partial<typeof draft>) => setDraft({ ...draft, ...fields })
  const name = (id: Id) => (tree.persons[id] ? fullName(tree.persons[id]) : 'Unknown')
  const ended = draft.status === 'divorced' || draft.status === 'separated'
  const toggle = (id: Id) =>
    setRemoved(removed.includes(id) ? removed.filter((r) => r !== id) : [...removed, id])

  const member = (id: Id, control?: ReactNode) => (
    <div key={id} className="flex items-end gap-3">
      <p className={`h-9 min-w-0 flex-1 truncate leading-9 font-medium ${removed.includes(id) ? 'line-through opacity-50' : ''}`}>
        {name(id)}
      </p>
      {control}
      <Button className="mb-0.5" onClick={() => toggle(id)} aria-label={`${removed.includes(id) ? 'Keep' : 'Unlink'} ${name(id)}`}>
        {removed.includes(id) ? 'Keep' : 'Unlink'}
      </Button>
    </div>
  )

  return (
    <FormDialog
      title="Edit family"
      onClose={onClose}
      onSave={() =>
        edit('Edit family', (t) => {
          updateUnion(t, union.id, {
            ...draft,
            marriageDate: normaliseDate(draft.marriageDate),
            marriagePlace: draft.marriagePlace.trim(),
            endDate: ended ? normaliseDate(draft.endDate) : draft.endDate,
            notes: draft.notes.trim()
          })
          t.unions[union.id]!.children = relations.map((r) => ({ ...r }))
          for (const id of removed) if (t.unions[union.id]) removeFromUnion(t, union.id, id)
        })
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Select label="Relationship" value={draft.status} onValue={(status) => set({ status })} options={STATUS_NAMES} />
        {ended ? (
          <DateField label={draft.status === 'divorced' ? 'Date divorced' : 'Date separated'} value={draft.endDate} onValue={(endDate) => set({ endDate })} />
        ) : (
          <span />
        )}
        <DateField label="Marriage date" value={draft.marriageDate} onValue={(marriageDate) => set({ marriageDate })} />
        <TextField label="Marriage place" value={draft.marriagePlace} onValue={(marriagePlace) => set({ marriagePlace })} />
      </div>
      <TextArea label="Notes" rows={2} value={draft.notes} onValue={(notes) => set({ notes })} />
      <div>
        <h3 className="mb-1 font-semibold">People in this family</h3>
        <p className="text-muted mb-2 text-xs">Unlinking takes someone out of this family. They stay in the tree.</p>
        <div className="flex flex-col gap-2">
          {union.partnerIds.map((id) => member(id))}
          {relations.map((child) =>
            member(
              child.personId,
              <Select
                label="Child is"
                className="w-36"
                value={child.relation}
                onValue={(relation) => setRelations(relations.map((r) => (r === child ? { ...r, relation } : r)))}
                options={RELATION_NAMES}
              />
            )
          )}
        </div>
      </div>
    </FormDialog>
  )
}
