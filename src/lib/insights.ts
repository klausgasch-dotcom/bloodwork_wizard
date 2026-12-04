import { statusOf } from './data'
import { linreg } from './stats'
import type { SeriesDef, SeriesPoint, UserTarget } from './types'

const YEAR = 365.25 * 86400000
const t = (d: string) => new Date(d + 'T00:00:00').getTime()

export interface Change { def: SeriesDef; prev: SeriesPoint; cur: SeriesPoint; pct: number; crossed: 'out' | 'in' | null }
export interface Persistent { def: SeriesDef; since: string; count: number; direction: 'high' | 'low'; last: SeriesPoint }
export interface Approaching { def: SeriesDef; last: SeriesPoint; limit: number; side: 'high' | 'low'; months: number }
export interface TargetStatus { def: SeriesDef; target: UserTarget; last: SeriesPoint | undefined; ok: boolean | null }

const out = (p: SeriesPoint) => { const s = statusOf(p.value, p.refLow, p.refHigh); return s === 'low' || s === 'high' ? s : null }

/** Latest vs. previous measurement: big relative change or crossing of the reference range. */
export function notableChanges(defs: SeriesDef[], series: Map<string, SeriesPoint[]>, minPct = 20): Change[] {
  const res: Change[] = []
  for (const def of defs) {
    const pts = series.get(def.code) ?? []
    if (pts.length < 2) continue
    const cur = pts[pts.length - 1], prev = pts[pts.length - 2]
    const pct = prev.value ? ((cur.value - prev.value) / Math.abs(prev.value)) * 100 : 0
    const wasOut = out(prev), isOut = out(cur)
    const crossed = !wasOut && isOut ? 'out' : wasOut && !isOut ? 'in' : null
    if (Math.abs(pct) >= minPct || crossed) res.push({ def, prev, cur, pct, crossed })
  }
  return res.sort((a, b) => Number(!!b.crossed) - Number(!!a.crossed) || Math.abs(b.pct) - Math.abs(a.pct))
}

/** Out of range in (at least) the last 2 measurements, same direction. */
export function persistentAbnormal(defs: SeriesDef[], series: Map<string, SeriesPoint[]>): Persistent[] {
  const res: Persistent[] = []
  for (const def of defs) {
    const pts = series.get(def.code) ?? []
    if (pts.length < 2) continue
    const last = pts[pts.length - 1]
    const dir = out(last)
    if (!dir) continue
    let i = pts.length - 1
    while (i >= 0 && out(pts[i]) === dir) i--
    const count = pts.length - 1 - i
    if (count >= 2) res.push({ def, since: pts[i + 1].date, count, direction: dir, last })
  }
  return res.sort((a, b) => b.count - a.count)
}

/** Currently in range, but the linear trend of the last ≤5 points reaches a limit within `horizonMonths`. */
export function approachingLimits(defs: SeriesDef[], series: Map<string, SeriesPoint[]>, horizonMonths = 18): Approaching[] {
  const res: Approaching[] = []
  for (const def of defs) {
    const pts = (series.get(def.code) ?? []).slice(-5)
    if (pts.length < 3) continue
    const last = pts[pts.length - 1]
    if (out(last)) continue
    const reg = linreg(pts.map((p) => t(p.date) / YEAR), pts.map((p) => p.value))
    if (!reg || reg.b === 0) continue
    const side: 'high' | 'low' = reg.b > 0 ? 'high' : 'low'
    const limit = side === 'high' ? last.refHigh : last.refLow
    if (limit == null) continue
    const years = (limit - last.value) / reg.b
    const months = years * 12
    if (months > 0 && months <= horizonMonths) res.push({ def, last, limit, side, months })
  }
  return res.sort((a, b) => a.months - b.months)
}

export function targetStatus(defs: SeriesDef[], series: Map<string, SeriesPoint[]>, targets: Map<string, UserTarget>): TargetStatus[] {
  const res: TargetStatus[] = []
  for (const [code, target] of targets) {
    const def = defs.find((d) => d.code === code)
    if (!def) continue
    const pts = series.get(code) ?? []
    const last = pts[pts.length - 1]
    const ok = last ? (target.target_low == null || last.value >= target.target_low) && (target.target_high == null || last.value <= target.target_high) : null
    res.push({ def, target, last, ok })
  }
  return res.sort((a, b) => Number(a.ok) - Number(b.ok))
}
