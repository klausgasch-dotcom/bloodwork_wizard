import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  CartesianGrid, Legend, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { useLabData } from '../lib/data'
import SeriesPicker from '../components/SeriesPicker'
import { MAX_SERIES, SERIES_COLORS } from '../lib/palette'
import { fmt } from '../lib/units'
import { linreg } from '../lib/stats'
import type { SeriesDef, SeriesPoint } from '../lib/types'
import { formatDate } from './Reports'

type Mode = 'single' | 'ref' | 'change'
const RANGES = [
  { key: 'all', label: 'Alles', years: 0 },
  { key: '5', label: '5 J.', years: 5 },
  { key: '3', label: '3 J.', years: 3 },
  { key: '1', label: '1 J.', years: 1 },
]
const DAY = 86400000

const t = (d: string) => new Date(d + 'T00:00:00').getTime()
const dateTick = (v: number) => new Date(v).toLocaleDateString('de-DE', { month: '2-digit', year: '2-digit' })

/** Position relative to the reference range: 0 % = lower limit, 100 % = upper limit. */
function refPercent(p: SeriesPoint): number | null {
  if (p.refLow != null && p.refHigh != null && p.refHigh > p.refLow) return ((p.value - p.refLow) / (p.refHigh - p.refLow)) * 100
  if (p.refHigh != null && p.refHigh > 0) return (p.value / p.refHigh) * 100
  if (p.refLow != null && p.refLow > 0) return (p.value / p.refLow) * 100
  return null
}

export default function Trends() {
  const { seriesDefs, series } = useLabData()
  const [params, setParams] = useSearchParams()
  const [mode, setMode] = useState<Mode>('single')
  const [range, setRange] = useState('all')
  const selected = (params.get('c') ?? '').split(',').filter((c) => series.has(c))
  const setSelected = (codes: string[]) => setParams(codes.length ? { c: codes.join(',') } : {}, { replace: true })
  const counts = useMemo(() => new Map([...series].map(([k, v]) => [k, v.length])), [series])

  const cutoff = useMemo(() => {
    const years = RANGES.find((r) => r.key === range)!.years
    return years ? Date.now() - years * 365.25 * DAY : -Infinity
  }, [range])

  const defs = selected.map((c) => seriesDefs.find((d) => d.code === c)!).filter(Boolean)
  const pts = (code: string) => (series.get(code) ?? []).filter((p) => t(p.date) >= cutoff)

  if (!seriesDefs.length) {
    return <div className="card">Noch keine Werte vorhanden. <Link to="/neu" className="text-brand-600">Bericht einlesen</Link></div>
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
      <aside className="card h-fit lg:sticky lg:top-20">
        <h2 className="mb-2 font-semibold">Parameter</h2>
        <SeriesPicker defs={seriesDefs} selected={selected} onChange={setSelected} max={MAX_SERIES} counts={counts} />
      </aside>
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="mr-auto text-2xl font-semibold">Verläufe</h1>
          <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm">
            {([['single', 'Einzeln'], ['ref', 'Gemeinsam: Referenz-%'], ['change', 'Gemeinsam: Änderung']] as const).map(([k, l]) => (
              <button key={k} onClick={() => setMode(k)} className={`rounded-md px-3 py-1 ${mode === k ? 'bg-brand-600 text-white' : 'text-slate-600'}`}>{l}</button>
            ))}
          </div>
          <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm">
            {RANGES.map((r) => (
              <button key={r.key} onClick={() => setRange(r.key)} className={`rounded-md px-2.5 py-1 ${range === r.key ? 'bg-slate-800 text-white' : 'text-slate-600'}`}>{r.label}</button>
            ))}
          </div>
        </div>

        {!defs.length && <div className="card text-slate-500">Wählen Sie links einen oder mehrere Parameter aus.</div>}

        {mode === 'single' && defs.map((d) => <SingleChart key={d.code} def={d} points={pts(d.code)} />)}

        {mode !== 'single' && defs.length > 0 && <CombinedChart defs={defs} pts={pts} mode={mode} />}
      </section>
    </div>
  )
}

function SingleChart({ def, points }: { def: SeriesDef; points: SeriesPoint[] }) {
  const data = points.map((p) => ({ ...p, t: t(p.date) }))
  const last = points[points.length - 1]
  const lo = last?.refLow ?? null, hi = last?.refHigh ?? null
  const vals = points.map((p) => p.value)
  const reg = points.length >= 3 ? linreg(data.map((p) => p.t / (365.25 * DAY)), vals) : null
  const trendPerYear = reg && last ? (reg.b / Math.abs(vals.reduce((a, b) => a + b, 0) / vals.length || 1)) * 100 : null
  const { domain, ticks } = niceScale(Math.min(...vals, lo ?? Infinity), Math.max(...vals, hi ?? -Infinity))

  return (
    <div className="card">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="font-semibold">{def.name}</h2>
        <span className="text-sm text-slate-400">{def.unit}</span>
        {last && <span className="text-sm">Zuletzt: <b>{fmt(last.value, def.decimals)}</b> ({formatDate(last.date)})</span>}
        {points.length > 1 && <span className="text-sm text-slate-500">Min {fmt(Math.min(...vals), def.decimals)} · Max {fmt(Math.max(...vals), def.decimals)}</span>}
        {trendPerYear != null && Number.isFinite(trendPerYear) && (
          <span className="text-sm text-slate-500">Trend {trendPerYear > 0 ? '+' : ''}{fmt(trendPerYear, 1)} %/Jahr</span>
        )}
      </div>
      {def.description && <p className="mb-2 text-xs text-slate-500">{def.description}</p>}
      {points.length === 0 ? <p className="text-sm text-slate-400">Keine Werte im Zeitraum.</p> : (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#eef0f3" vertical={false} />
              <XAxis dataKey="t" type="number" scale="time" domain={['dataMin - 1296000000', 'dataMax + 1296000000']} tickFormatter={dateTick} tick={{ fontSize: 12, fill: '#64748b' }} stroke="#cbd5e1" />
              <YAxis domain={domain} ticks={ticks} tick={{ fontSize: 12, fill: '#64748b' }} stroke="#cbd5e1" width={56}
                tickFormatter={(v: number) => fmt(v, 3)} />
              {(lo != null || hi != null) && (
                <ReferenceArea y1={lo ?? domain[0]} y2={hi ?? domain[1]} fill="#10b981" fillOpacity={0.09} stroke="none" ifOverflow="hidden" />
              )}
              {lo != null && <ReferenceLine y={lo} stroke="#10b981" strokeDasharray="4 4" strokeOpacity={0.6} />}
              {hi != null && <ReferenceLine y={hi} stroke="#10b981" strokeDasharray="4 4" strokeOpacity={0.6} />}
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
    </div>
  )
}

/** Round axis bounds to "nice" steps (1, 2, 2.5, 5 × 10^n) with ~5 ticks; never below 0 for positive data. */
function niceScale(min: number, max: number): { domain: [number, number]; ticks: number[] } {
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

function CombinedChart({ defs, pts, mode }: { defs: SeriesDef[]; pts: (c: string) => SeriesPoint[]; mode: 'ref' | 'change' }) {
  // one row per report date, one column per series
  const rows = new Map<number, Record<string, number>>()
  const skipped: string[] = []
  for (const d of defs) {
    const list = pts(d.code)
    const base = list[0]?.value
    let any = false
    for (const p of list) {
      const v = mode === 'ref' ? refPercent(p) : base ? ((p.value - base) / Math.abs(base)) * 100 : null
      if (v == null) continue
      any = true
      const row = rows.get(t(p.date)) ?? { t: t(p.date) }
      row[d.code] = v
      rows.set(t(p.date), row)
    }
    if (!any) skipped.push(d.name)
  }
  const data = [...rows.values()].sort((a, b) => a.t - b.t)

  return (
    <div className="card">
      <p className="mb-2 text-sm text-slate-500">
        {mode === 'ref'
          ? 'Lage im Referenzbereich: 0 % = Untergrenze, 100 % = Obergrenze (grünes Band). So lassen sich Werte mit verschiedenen Einheiten vergleichen.'
          : 'Prozentuale Änderung gegenüber dem ersten Wert im Zeitraum.'}
      </p>
      {skipped.length > 0 && <p className="mb-2 text-xs text-amber-700">Ohne Referenzbereich, nicht darstellbar: {skipped.join(', ')}</p>}
      <div className="h-96">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#eef0f3" vertical={false} />
            <XAxis dataKey="t" type="number" scale="time" domain={['dataMin - 1296000000', 'dataMax + 1296000000']} tickFormatter={dateTick} tick={{ fontSize: 12, fill: '#64748b' }} stroke="#cbd5e1" />
            <YAxis tick={{ fontSize: 12, fill: '#64748b' }} stroke="#cbd5e1" width={56} tickFormatter={(v: number) => `${fmt(v, 0)} %`} />
            {mode === 'ref' && <ReferenceArea y1={0} y2={100} fill="#10b981" fillOpacity={0.09} stroke="none" />}
            {mode === 'change' && <ReferenceLine y={0} stroke="#94a3b8" />}
            <Tooltip
              labelFormatter={(v) => new Date(Number(v)).toLocaleDateString('de-DE')}
              formatter={(v, name) => [`${fmt(Number(v), 0)} %`, defs.find((d) => d.code === name)?.name ?? String(name)]}
            />
            <Legend formatter={(code) => <span className="text-sm text-slate-700">{defs.find((d) => d.code === code)?.name}</span>} />
            {defs.map((d, i) => (
              <Line key={d.code} dataKey={d.code} stroke={SERIES_COLORS[i]} strokeWidth={2} connectNulls isAnimationActive={false}
                dot={{ r: 4, fill: SERIES_COLORS[i], stroke: '#fff', strokeWidth: 2 }} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
