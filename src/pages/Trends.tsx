import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  CartesianGrid, Legend, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { useLabData } from '../lib/data'
import SeriesPicker from '../components/SeriesPicker'
import TrendChart, { dateTick, t } from '../components/TrendChart'
import { categoryOf } from '../lib/events'
import { MAX_SERIES, SERIES_COLORS } from '../lib/palette'
import { fmt } from '../lib/units'
import type { LabEvent, SeriesDef, SeriesPoint } from '../lib/types'

type Mode = 'single' | 'ref' | 'change'


/** Position relative to the reference range: 0 % = lower limit, 100 % = upper limit. */
function refPercent(p: SeriesPoint): number | null {
  if (p.refLow != null && p.refHigh != null && p.refHigh > p.refLow) return ((p.value - p.refLow) / (p.refHigh - p.refLow)) * 100
  if (p.refHigh != null && p.refHigh > 0) return (p.value / p.refHigh) * 100
  if (p.refLow != null && p.refLow > 0) return (p.value / p.refLow) * 100
  return null
}

export default function Trends() {
  const { seriesDefs, series, events, targets, reload } = useLabData()
  const [params, setParams] = useSearchParams()
  const [mode, setMode] = useState<Mode>('single')
  const selected = (params.get('c') ?? '').split(',').filter((c) => series.has(c))
  const setSelected = (codes: string[]) => setParams(codes.length ? { c: codes.join(',') } : {}, { replace: true })
  const counts = useMemo(() => new Map([...series].map(([k, v]) => [k, v.length])), [series])

  const defs = selected.map((c) => seriesDefs.find((d) => d.code === c)!).filter(Boolean)
  // time range comes from the global year filter in the header
  const pts = (code: string) => series.get(code) ?? []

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
        </div>

        {!defs.length && <div className="card text-slate-500">Wählen Sie links einen oder mehrere Parameter aus.</div>}

        {mode === 'single' && defs.map((d) => (
          <TrendChart key={d.code} def={d} points={pts(d.code)} events={events} target={targets.get(d.code)} editable onTargetSaved={reload} />
        ))}

        {mode !== 'single' && defs.length > 0 && <CombinedChart defs={defs} pts={pts} mode={mode} events={events} />}
      </section>
    </div>
  )
}

function CombinedChart({ defs, pts, mode, events }: { defs: SeriesDef[]; pts: (c: string) => SeriesPoint[]; mode: 'ref' | 'change'; events: LabEvent[] }) {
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
          <LineChart data={data} margin={{ top: 18, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#eef0f3" vertical={false} />
            <XAxis dataKey="t" type="number" scale="time" domain={['dataMin - 1296000000', 'dataMax + 1296000000']} tickFormatter={dateTick} tick={{ fontSize: 12, fill: '#64748b' }} stroke="#cbd5e1" />
            <YAxis tick={{ fontSize: 12, fill: '#64748b' }} stroke="#cbd5e1" width={56} tickFormatter={(v: number) => `${fmt(v, 0)} %`} />
            {mode === 'ref' && <ReferenceArea y1={0} y2={100} fill="#10b981" fillOpacity={0.09} stroke="none" />}
            {mode === 'change' && <ReferenceLine y={0} stroke="#94a3b8" />}
            {data.length > 0 && events.filter((e) => t(e.event_date) >= data[0].t - 1296000000 && t(e.event_date) <= data[data.length - 1].t + 1296000000).map((e) => (
              <ReferenceLine key={e.id} x={t(e.event_date)} stroke={categoryOf(e.category).color} strokeWidth={1.5}
                label={{ value: e.title.length > 22 ? e.title.slice(0, 21) + '…' : e.title, position: 'insideTopLeft', fontSize: 11, fill: '#334155', offset: 4 }} />
            ))}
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
