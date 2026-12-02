import type { LabValue } from './types'
import { statusOf } from './data'

/** Status of a stored value using its own printed range, falling back to the printed flag. */
export function valueStatus(v: Pick<LabValue, 'value' | 'ref_low' | 'ref_high' | 'flag'>): 'low' | 'high' | 'ok' | 'unknown' {
  if (v.value != null) {
    const s = statusOf(v.value, v.ref_low, v.ref_high)
    if (s !== 'unknown') return s
  }
  if (v.flag === 'H' || v.flag === 'HH') return 'high'
  if (v.flag === 'L' || v.flag === 'LL') return 'low'
  return 'unknown'
}

export function StatusPill({ s }: { s: ReturnType<typeof valueStatus> }) {
  if (s === 'high') return <span className="pill-high">hoch</span>
  if (s === 'low') return <span className="pill-low">niedrig</span>
  if (s === 'ok') return <span className="pill-ok">ok</span>
  return null
}
