// Which Mwiri school(s) a member attended. MOBA is for every Mwirian, so sign-up offers all three.
export const SCHOOLS = [
  { id: 'bcm', label: 'Mwiri College (BCM)' },
  { id: 'mps', label: 'Mwiri Primary School (MPS) only' },
  { id: 'both', label: 'Both Mwiri Primary School and Mwiri College' },
]
export const schoolLabel = id => SCHOOLS.find(s => s.id === id)?.label || SCHOOLS[0].label
// MPS-only members have no college house, and their cohort is the year they started P1.
export const isMpsOnly = school => school === 'mps'

// Member numbers are stored as MWI-1995-HAN-023 (or MPS-2003-014) and shown as MWI · 1995 · HAN · 023.
export const showNumber = n => (n ? n.replace(/-/g, ' · ') : '')
