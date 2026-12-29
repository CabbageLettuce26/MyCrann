import type { EventType } from '../model/types'

/** Tags with an event type of their own. The first for each type is the one written. */
export const EVENT_TAGS: Record<string, EventType> = {
  BIRT: 'birth',
  CHR: 'christening',
  BAPM: 'christening',
  DEAT: 'death',
  BURI: 'burial',
  OCCU: 'occupation',
  RESI: 'residence',
  EDUC: 'education',
  IMMI: 'immigration',
  _MILT: 'military',
  _MILI: 'military'
}

/** Other standard events and facts. They come in as custom events with these names. */
export const NAMED_TAGS: Record<string, string> = {
  ADOP: 'Adoption',
  BARM: 'Bar mitzvah',
  BASM: 'Bat mitzvah',
  BLES: 'Blessing',
  CAST: 'Caste',
  CENS: 'Census',
  CHRA: 'Adult christening',
  CONF: 'Confirmation',
  CREM: 'Cremation',
  DSCR: 'Description',
  EMIG: 'Emigration',
  EVEN: '',
  FACT: '',
  FCOM: 'First communion',
  GRAD: 'Graduation',
  IDNO: 'ID number',
  NATI: 'Nationality',
  NATU: 'Naturalisation',
  NCHI: 'Number of children',
  NMR: 'Number of marriages',
  ORDN: 'Ordination',
  PROB: 'Probate',
  PROP: 'Property',
  RELI: 'Religion',
  RETI: 'Retirement',
  SSN: 'Social security number',
  TITL: 'Title',
  WILL: 'Will'
}

export const FAMILY_TAGS: Record<string, string> = {
  ANUL: 'Annulment',
  CENS: 'Census',
  DIVF: 'Divorce filed',
  ENGA: 'Engagement',
  EVEN: 'Event',
  FACT: 'Fact',
  MARB: 'Banns',
  MARC: 'Marriage contract',
  MARL: 'Marriage licence',
  MARS: 'Marriage settlement',
  NCHI: 'Number of children',
  RESI: 'Residence'
}

/** How this app writes things GEDCOM has no tag for. */
export const MILITARY = 'Military service'
export const SEPARATION = 'Separation'
export const PARTNERS = 'Unmarried partners'

/** Bookkeeping that means nothing outside the program that wrote it. */
export const IGNORED = new Set(['CHAN', 'RIN', 'UID', '_UID', '_CREA', '_UPD', 'FAMS', 'FAMC', 'SUBM', 'HUSB', 'WIFE', 'CHIL', '_HOME'])
