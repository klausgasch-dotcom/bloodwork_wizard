import { useState } from 'react'
import {
  CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { supabase } from '../lib/supabase'
import { SERIES_COLORS } from '../lib/palette'
import { fmt, parseNumber } from '../lib/units'
import { linreg } from '../lib/stats'
import { categoryOf } from '../lib/events'
import type { LabEvent, SeriesDef, SeriesPoint, UserTarget } from '../lib/types'

const DAY = 86400000
const PAD = 15 * DAY
export const t = (d: string) => new Date(d + 'T00:00:00').getTime()
export const dateTick = (v: number) => new Date(v).toLocaleDateString('de-DE', { month: '2-digit', year: '2-digit' })
const formatDate = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
const TARGET_COLOR = '#2259bd'
const shorten = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

/** Single-parameter trend: reference band (green), personal target (blue dashed), events (vertical markers). */
export default function TrendChart({ def, points, events = [], target, editable = false, onTargetSaved, height = 256, compact = false, width }: {
  def: SeriesDef
  points: SeriesPoint[]
  events?: LabEvent[]
  target?: UserTarget
  editable?: boolean
  onTargetSaved?: () => void
  height?: number
  compact?: boolean
  /** fixed pixel width (for print, where ResponsiveContainer does not re-measure) */
  width?: number
}) {
  const data = points.map((p) => ({ ...p, t: t(p.date) }))
  const last = points[points.length - 1]
  const lo = last?.refLow ?? null, hi = last?.refHigh ?? null
  const tLo = target?.target_low ?? null, tHi = target?.target_high ?? null
  const vals = points.map((p) => p.value)
  const reg = points.length >= 3 ? linreg(data.map((p) => p.t / (365.25 * DAY)), vals) : null
  const mean = vals.reduce((a, b) => a + b, 0) / (vals.length || 1)
  const trendPerYear = reg && last ? (reg.b / Math.abs(mean || 1)) * 100 : null
  const { domain, ticks } = niceScale(
    Math.min(...vals, lo ?? Infinity, tLo ?? Infinity),
    Math.max(...vals, hi ?? -Infinity, tHi ?? -Infinity),
  )
  const xMin = data.length ? data[0].t - PAD : 0
  const xMax = data.length ? data[data.length - 1].t + PAD : 1
  const visibleEvents = events.filter((e) => {
    const s = t(e.event_date), en = e.end_date ? t(e.end_date) : s
    return en >= xMin && s <= xMax
  })
  const inTarget = last && (tLo != null || tHi != null)
    ? (tLo == null || last.value >= tLo) && (tHi == null || last.value <= tHi)
    : null

  return (
    <div className="card break-inside-avoid">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="font-semibold">{def.name}</h2>
        <span className="text-sm text-slate-400">{def.unit}</span>
        {last && <span className="text-sm">Zuletzt: <b>{fmt(last.value, def.decimals)}</b> ({formatDate(last.date)})</span>}
        {points.length > 1 && <span className="text-sm text-slate-500">Min {fmt(Math.min(...vals), def.decimals)} · Max {fmt(Math.max(...vals), def.decimals)}</span>}
        {trendPerYear != null && Number.isFinite(trendPerYear) && (
          <span className="text-sm text-slate-500">Trend {trendPerYear > 0 ? '+' : ''}{fmt(trendPerYear, 1)} %/Jahr</span>
        )}
        <TargetInfo def={def} target={target} inTarget={inTarget} editable={editable} onSaved={onTargetSaved} />
      </div>
      {!compact && def.description && <p className="mb-2 text-xs text-slate-500">{def.description}</p>}
      {points.length === 0 ? <p className="text-sm text-slate-400">Keine Werte im Zeitraum.</p> : (
        <div style={{ height }}>
          <ResponsiveContainer width={width ?? '100%'} height="100%">
            <LineChart data={data} margin={{ top: visibleEvents.length ? 18 : 8, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#eef0f3" vertical={false} />
              <XAxis dataKey="t" type="number" scale="time" domain={[xMin, xMax]} tickFormatter={dateTick} tick={{ fontSize: 12, fill: '#64748b' }} stroke="#cbd5e1" />
              <YAxis domain={domain} ticks={ticks} tick={{ fontSize: 12, fill: '#64748b' }} stroke="#cbd5e1" width={56}
                tickFormatter={(v: number) => fmt(v, 3)} />
              {(lo != null || hi != null) && (
                <ReferenceArea y1={lo ?? domain[0]} y2={hi ?? domain[1]} fill="#10b981" fillOpacity={0.09} stroke="none" ifOverflow="hidden" />
              )}
              {lo != null && <ReferenceLine y={lo} stroke="#10b981" strokeDasharray="4 4" strokeOpacity={0.6} />}
              {hi != null && <ReferenceLine y={hi} stroke="#10b981" strokeDasharray="4 4" strokeOpacity={0.6} />}
              {tLo != null && <ReferenceLine y={tLo} stroke={TARGET_COLOR} strokeDasharray="2 3" strokeWidth={1.5} />}
              {tHi != null && <ReferenceLine y={tHi} stroke={TARGET_COLOR} strokeDasharray="2 3" strokeWidth={1.5} />}
              {visibleEvents.filter((e) => e.end_date).map((e) => (
                <ReferenceArea key={`a-${e.id}`} x1={Math.max(t(e.event_date), xMin)} x2={Math.min(t(e.end_date!), xMax)}
                  fill={categoryOf(e.category).color} fillOpacity={0.06} stroke="none" ifOverflow="hidden" />
              ))}
              {visibleEvents.filter((e) => t(e.event_date) >= xMin).map((e) => (
                <ReferenceLine key={e.id} x={t(e.event_date)} stroke={categoryOf(e.category).color} strokeWidth={1.5}
                  label={{ value: shorten(e.title, compact ? 12 : 22), position: 'insideTopLeft', fontSize: compact ? 9 : 11, fill: '#334155', offset: 4 }} />
              ))}
              <Tooltip content={<PointTooltip def={def} />} />
              <Line dataKey="value" stroke={SERIES_COLORS[0]} strokeWidth={2} isAnimationActive={false}
                dot={(props) => {
                  const p = props.payload as SeriesPoint
                  const out = (p.refLow != null && p.value < p.refLow) || (p.refHigh != null && p.value > p.refHigh)
                  return <circle key={props.index} cx={props.cx} cy={props.cy} r={out ? 5 : 4} fill={out ? '#dc2626' : SERIES_COLORS[0]} stroke="#fff" strokeWidth={2} />
                }}
                activeDot={{ r: 6, stroke: '#fff', strokeWidth: 2 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      {!compact && (lo != null || hi != null || tLo != null || tHi != null || visibleEvents.length > 0) && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
          {(lo != null || hi != null) && <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-4 rounded-sm bg-emerald-100" /> Referenzbereich Labor</span>}
          {(tLo != null || tHi != null) && <span className="flex items-center gap-1"><span className="inline-block w-4 border-t-2 border-dotted" style={{ borderColor: TARGET_COLOR }} /> persönliches Ziel</span>}
          {[...new Set(visibleEvents.map((e) => e.category))].map((c) => (
            <span key={c} className="flex items-center gap-1"><span className="inline-block h-3 w-0.5" style={{ background: categoryOf(c).color }} /> {categoryOf(c).label}</span>
          ))}
        </div>
      )}
    </div>
  )
}

function TargetInfo({ def, target, inTarget, editable, onSaved }: {
  def: SeriesDef; target?: UserTarget; inTarget: boolean | null; editable: boolean; onSaved?: () => void
}) {
  const [edit, setEdit] = useState(false)
  const [low, setLow] = useState(target?.target_low != null ? String(target.target_low).replace('.', ',') : '')
  const [high, setHigh] = useState(target?.target_high != null ? String(target.target_high).replace('.', ',') : '')
  const [busy, setBusy] = useState(false)
  const has = target && (target.target_low != null || target.target_high != null)
  const text = has ? `${target!.target_low != null ? fmt(target!.target_low, 3) : ''}${target!.target_low != null && target!.target_high != null ? '–' : ''}${target!.target_low == null ? '≤ ' : ''}${target!.target_high != null ? fmt(target!.target_high, 3) : ''}${target!.target_high == null ? ' (min.)' : ''}` : ''

  const save = async () => {
    setBusy(true)
    const l = parseNumber(low), h = parseNumber(high)
    if (l == null && h == null) await supabase.from('user_targets').delete().eq('code', def.code)
    else await supabase.from('user_targets').upsert({ code: def.code, target_low: l, target_high: h, updated_at: new Date().toISOString() })
    setBusy(false); setEdit(false); onSaved?.()
  }

  if (edit) {
    return (
      <span className="flex items-center gap-1 text-sm">
        Ziel
        <input className="input-sm w-16 text-right" placeholder="min" value={low} onChange={(e) => setLow(e.target.value)} />
        –
        <input className="input-sm w-16 text-right" placeholder="max" value={high} onChange={(e) => setHigh(e.target.value)} />
        <button className="btn-primary px-2 py-1" disabled={busy} onClick={save}>OK</button>
        <button className="px-1 text-slate-400" onClick={() => setEdit(false)}>✕</button>
      </span>
    )
  }
  return (
    <span className="ml-auto flex items-center gap-2 text-sm">
      {has && (
        <span className={inTarget === false ? 'font-medium text-amber-700' : 'text-brand-700'}>
          Ziel {text}{inTarget === false ? ' · verfehlt' : inTarget ? ' · erreicht' : ''}
        </span>
      )}
      {editable && <button className="text-brand-600 hover:underline" onClick={() => setEdit(true)}>{has ? 'ändern' : 'Ziel festlegen'}</button>}
    </span>
  )
}

/** Round axis bounds to "nice" steps (1, 2, 2.5, 5 × 10^n) with ~5 ticks; never below 0 for positive data. */
export function niceScale(min: number, max: number): { domain: [number, number]; ticks: number[] } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { domain: [0, 1], ticks: [0, 1] }
  if (min === max) { const d = Math.abs(min) * 0.1 || 1; min -= d; max += d }
  const span = (max - min) * 1.15
  const raw = span / 5
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!
  let lo = Math.floor((min - (max - min) * 0.05) / step) * step
  if (min >= 0 && lo < 0) lo = 0
  const hi = Math.ceil((max + (max - min) * 0.05) / step) * step
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v / step) * step)
  return { domain: [lo, hi], ticks: ticks.map((v) => Number(v.toPrecision(10))) }
}

function PointTooltip({ active, payload, def }: { active?: boolean; payload?: { payload: SeriesPoint }[]; def: SeriesDef }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow">
      <div className="text-xs text-slate-500">{formatDate(p.date)}</div>
      <div className="font-semibold">{p.comparator ?? ''}{fmt(p.value, def.decimals + 1)} {def.unit}</div>
      {(p.refLow != null || p.refHigh != null) && (
        <div className="text-xs text-slate-500">Referenz: {fmt(p.refLow, 3)} – {fmt(p.refHigh, 3)}</div>
      )}
    </div>
  )
}
