import type { EventCategory } from './types'

export const EVENT_CATEGORIES: { key: EventCategory; label: string; color: string }[] = [
  { key: 'medikament', label: 'Medikament', color: '#6a4ce2' },
  { key: 'ergaenzung', label: 'Nahrungsergänzung', color: '#008a17' },
  { key: 'erkrankung', label: 'Erkrankung / Infekt', color: '#f47230' },
  { key: 'lebensstil', label: 'Lebensstil', color: '#00a888' },
  { key: 'sonstiges', label: 'Sonstiges', color: '#64748b' },
]
export const categoryOf = (k: EventCategory) => EVENT_CATEGORIES.find((c) => c.key === k) ?? EVENT_CATEGORIES[4]
