import { useMemo, useState } from 'react'
import { Avatar } from '../../components/Avatar'
import { describe } from '../../components/PersonSearch'
import { Button, DateField, FormDialog, Select, TextField } from '../../components/ui'
import { normaliseDate } from '../../core/dates/dates'
import { addChild, addParent, addPerson, addSibling, addSpouse, addUnion, fullName, newEvent } from '../../core/model/edits'
import { parentUnions, partnerIn, partnerUnions } from '../../core/model/family'
import { GENDER_NAMES, RELATION_NAMES, STATUS_NAMES } from '../../core/model/labels'
import type { ChildRelation, Gender, Id, Person, Tree, UnionStatus } from '../../core/model/types'
import { searchPeople } from '../../core/search'
import { useTree } from '../../store/tree'
import { useUi, type Adding } from '../../store/ui'

const NEW_FAMILY = 'new'

/** Adds someone new, or links someone already in the tree. */
export function RelativeDialog({ adding }: { adding: Adding }) {
  const { edit } = useTree()
  const tree = useTree((s) => s.history.tree)
  const { add, openPerson } = useUi()
  const close = () => add(null)
  const { kind } = adding
  const person = adding.kind === 'person' ? undefined : tree.persons[adding.personId]
  const families = useMemo(() => familyChoices(tree, adding), [tree, adding])

  const [familyId, setFamilyId] = useState<string>(
    () => (adding.kind !== 'person' && adding.unionId) || families[0]?.[0] || NEW_FAMILY
  )
  const family = tree.unions[familyId]
  const [firstName, setFirstName] = useState('')
  const [middleName, setMiddleName] = useState('')
  const [lastName, setLastName] = useState(() => (person ? likelySurname(tree, adding, person) : ''))
  const [gender, setGender] = useState<Gender>('unknown')
  const [born, setBorn] = useState('')
  const [birthPlace, setBirthPlace] = useState('')
  const [died, setDied] = useState('')
  const [deathPlace, setDeathPlace] = useState('')
  const [relation, setRelation] = useState<ChildRelation>('biological')
  const [status, setStatus] = useState<UnionStatus>('unknown')
  const [marriageDate, setMarriageDate] = useState('')
  const [marriagePlace, setMarriagePlace] = useState('')
  const [wholeFamily, setWholeFamily] = useState(false)
  const [hint, setHint] = useState('')

  const typed = `${firstName} ${middleName} ${lastName}`.trim()
  const matches = useMemo(
    () => (firstName.trim() || lastName.trim() ? searchPeople(tree, typed, 6) : []).filter((p) => p !== person).slice(0, 4),
    [tree, typed, person]
  )
  const siblings =
    kind === 'parent' && person && family?.partnerIds.length === 1
      ? family.children.filter((c) => c.personId !== person.id).map((c) => tree.persons[c.personId]).filter((p) => p !== undefined)
      : []

  const link = (t: Tree, id: Id) => {
    if (adding.kind === 'person') return
    const { personId } = adding
    const unionId = familyId === NEW_FAMILY ? undefined : familyId
    if (kind === 'parent') addParent(t, personId, id, { unionId, relation, wholeFamily })
    if (kind === 'sibling') addSibling(t, personId, id, unionId)
    if (kind === 'child') addChild(t, unionId ?? addUnion(t, [personId]), id, relation)
    if (kind === 'spouse') {
      addSpouse(t, personId, id, {
        status,
        marriageDate: normaliseDate(marriageDate),
        marriagePlace: marriagePlace.trim()
      })
    }
  }

  const saveNew = () => {
    if (!firstName.trim() && !lastName.trim()) {
      setHint('Type a first or last name.')
      return false
    }
    const events = [
      (born.trim() || birthPlace.trim()) && newEvent('birth', { date: normaliseDate(born), place: birthPlace.trim() }),
      (died.trim() || deathPlace.trim()) && newEvent('death', { date: normaliseDate(died), place: deathPlace.trim() })
    ].filter((e) => typeof e === 'object')
    let id = ''
    const saved = edit(`Add ${typed.replace(/\s+/g, ' ')}`, (t) => {
      id = addPerson(t, {
        firstName: firstName.trim(),
        middleName: middleName.trim(),
        lastName: lastName.trim(),
        gender,
        events
      })
      // The first person added is most likely the user.
      if (Object.keys(t.persons).length === 1) t.info.tree.homePersonId = id
      link(t, id)
    })
    if (saved && kind === 'person') openPerson(id)
    return saved
  }

  const linkExisting = (existing: Person) => {
    if (kind === 'person') openPerson(existing.id)
    else if (!edit(`Link ${fullName(existing)}`, (t) => link(t, existing.id))) return
    close()
  }

  const title = {
    person: 'Add person',
    parent: 'Add parent',
    spouse: 'Add partner',
    child: 'Add child',
    sibling: 'Add sibling'
  }[kind]

  return (
    <FormDialog title={person ? `${title} of ${fullName(person)}` : title} saveLabel="Add new person" wide onSave={saveNew} onClose={close}>
      {families.length > 0 && (
        <Select
          label={kind === 'child' ? 'Other parent' : 'Which parents'}
          value={familyId}
          onValue={setFamilyId}
          options={families}
        />
      )}
      {kind === 'spouse' && (
        <div className="grid grid-cols-3 gap-4">
          <Select label="Relationship" value={status} onValue={setStatus} options={STATUS_NAMES} />
          <DateField label="Marriage date" value={marriageDate} onValue={setMarriageDate} />
          <TextField label="Marriage place" value={marriagePlace} onValue={setMarriagePlace} />
        </div>
      )}
      <div className="grid grid-cols-3 gap-4">
        <TextField label="First name" autoFocus value={firstName} onValue={setFirstName} />
        <TextField label="Middle name" value={middleName} onValue={setMiddleName} />
        <TextField label="Last name (at birth)" value={lastName} onValue={setLastName} />
      </div>
      {matches.length > 0 && (
        <div className="bg-page rounded-xl p-3">
          <p className="text-muted mb-1 text-xs font-medium">Already in the tree?</p>
          {matches.map((match) => (
            <div key={match.id} className="flex items-center gap-3 py-1">
              <Avatar person={match} size={28} />
              <p className="min-w-0 flex-1 truncate">
                <span className="font-medium">{fullName(match)}</span>{' '}
                <span className="text-muted text-xs">{describe(tree, match)}</span>
              </p>
              <Button aria-label={`Use ${fullName(match)}`} onClick={() => linkExisting(match)}>
                {kind === 'person' ? 'Open' : 'Use this person'}
              </Button>
            </div>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Select label="Gender" value={gender} onValue={setGender} options={GENDER_NAMES} />
        {kind === 'child' || (kind === 'parent' && !family) ? (
          <Select
            label="Type of parent and child link"
            value={relation}
            onValue={setRelation}
            options={RELATION_NAMES}
          />
        ) : (
          <span />
        )}
        <DateField label="Birth date" value={born} onValue={setBorn} />
        <TextField label="Birth place" value={birthPlace} onValue={setBirthPlace} />
        <DateField label="Death date" placeholder="Leave blank if living" value={died} onValue={setDied} />
        <TextField label="Death place" value={deathPlace} onValue={setDeathPlace} />
      </div>
      {siblings.length > 0 && (
        <label className="flex items-start gap-2">
          <input type="checkbox" className="accent-accent mt-0.5 size-4" checked={wholeFamily} onChange={(e) => setWholeFamily(e.target.checked)} />
          <span>Also the parent of {siblings.map(fullName).join(', ')}</span>
        </label>
      )}
      {hint && <p className="text-danger">{hint}</p>}
    </FormDialog>
  )
}

/** Families the new person could join, as choices for a list. */
function familyChoices(tree: Tree, adding: Adding): [string, string][] {
  if (adding.kind === 'person' || adding.kind === 'spouse') return []
  const names = (ids: Id[]) => ids.map((id) => tree.persons[id]).filter((p) => p !== undefined).map(fullName).join(' and ')
  if (adding.kind === 'child') {
    const families = partnerUnions(tree, adding.personId).map((union): [string, string] => {
      const partnerId = partnerIn(union, adding.personId)
      return [union.id, partnerId ? names([partnerId]) : `Not known (parent of ${names(union.children.map((c) => c.personId))})`]
    })
    return [...families, [NEW_FAMILY, families.length ? 'Someone else, not known' : 'Not known']]
  }
  const unions = parentUnions(tree, adding.personId)
  const open = adding.kind === 'parent' ? unions.filter((u) => u.partnerIds.length < 2) : unions
  const families = open.map((union): [string, string] => [
    union.id,
    union.partnerIds.length ? `${adding.kind === 'parent' ? 'Together with ' : ''}${names(union.partnerIds)}` : 'Not known yet'
  ])
  // With nothing to choose between, the list is left out.
  if (adding.kind === 'parent' && unions.length > 0) families.push([NEW_FAMILY, 'A separate set of parents, e.g. adoptive'])
  return families
}

/** Children usually share a father's surname, so offer it to save typing. */
function likelySurname(tree: Tree, adding: Adding, person: Person): string {
  if (adding.kind === 'sibling') return person.lastName
  if (adding.kind === 'parent') {
    const known = adding.unionId ? tree.unions[adding.unionId]?.partnerIds : undefined
    return known?.length ? '' : person.lastName
  }
  if (adding.kind !== 'child') return ''
  const unions = partnerUnions(tree, person.id)
  const union = adding.unionId ? tree.unions[adding.unionId] : unions[0]
  const partner = union ? tree.persons[partnerIn(union, person.id) ?? ''] : undefined
  return person.gender === 'female' && partner ? partner.lastName : person.lastName
}
