import { useMemo, useState } from 'react'
import { CartesianGrid, Line, ComposedChart, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts'
import { useLabData } from '../lib/data'
import SeriesPicker from '../components/SeriesPicker'
import { divergingColor, SERIES_COLORS } from '../lib/palette'
import { linreg, pearson } from '../lib/stats'
import { fmt } from '../lib/units'
import { formatDate } from './Reports'

const MIN_N = 4
const SOLID_N = 8

export default function Correlations() {
  const { seriesDefs, series } = useLabData()
  const counts = useMemo(() => new Map([...series].map(([k, v]) => [k, v.length])), [series])
  const eligible = seriesDefs.filter((d) => (counts.get(d.code) ?? 0) >= 3)
  const [selected, setSelected] = useState<string[]>(() =>
    [...eligible].sort((a, b) => (counts.get(b.code) ?? 0) - (counts.get(a.code) ?? 0)).slice(0, 10).map((d) => d.code),
  )
  const [pair, setPair] = useState<[string, string] | null>(null)
  const defs = selected.map((c) => seriesDefs.find((d) => d.code === c)!).filter(Boolean)

  const paired = (a: string, b: string) => {
    const mb = new Map((series.get(b) ?? []).map((p) => [p.reportId, p]))
    return (series.get(a) ?? []).filter((p) => mb.has(p.reportId)).map((p) => ({ x: p.value, y: mb.get(p.reportId)!.value, date: p.date }))
  }

  const matrix = useMemo(() => {
    const m = new Map<string, { r: number | null; n: number }>()
    for (const a of selected) for (const b of selected) {
      const pts = paired(a, b)
      m.set(`${a}|${b}`, { r: pts.length >= MIN_N ? pearson(pts.map((p) => p.x), pts.map((p) => p.y)) : null, n: pts.length })
    }
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, series])

  const strongest = [...matrix.entries()]
    .filter(([k, v]) => { const [a, b] = k.split('|'); return a < b && v.r != null })
    .sort((x, y) => Math.abs(y[1].r!) - Math.abs(x[1].r!))
    .slice(0, 8)

  const name = (c: string) => seriesDefs.find((d) => d.code === c)?.name ?? c

  if (eligible.length < 2) {
    return <div className="card">Für Zusammenhänge werden mindestens zwei Parameter mit je ≥ 3 Messungen benötigt.</div>
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
      <aside className="card h-fit lg:sticky lg:top-20">
        <h2 className="mb-2 font-semibold">Parameter</h2>
        <SeriesPicker defs={eligible} selected={selected} onChange={setSelected} max={16} counts={counts} />
      </aside>
      <section className="space-y-4">
        <h1 className="text-2xl font-semibold">Zusammenhänge</h1>
        <p className="text-sm text-slate-500">
          Korrelationskoeffizient nach Pearson (r) zwischen Werten, die im selben Bericht gemessen wurden.
          <span className="ml-1 inline-block h-3 w-3 rounded-sm align-middle" style={{ background: divergingColor(1) }} /> gleichläufig,
          <span className="ml-1 inline-block h-3 w-3 rounded-sm align-middle" style={{ background: divergingColor(-1) }} /> gegenläufig.
          Erst ab {MIN_N} gemeinsamen Messungen berechnet; unter {SOLID_N} Messungen blass dargestellt, weil wenig belastbar.
          Eine Korrelation belegt keinen ursächlichen Zusammenhang.
        </p>

        {defs.length >= 2 && (
          <div className="card overflow-auto">
            <table className="text-xs">
              <thead>
                <tr>
                  <th />
                  {defs.map((d) => (
                    <th key={d.code} className="h-32 w-10 align-bottom font-medium text-slate-600">
                      <div className="mx-auto w-4 whitespace-nowrap [writing-mode:vertical-rl] rotate-180">{d.name}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {defs.map((row) => (
                  <tr key={row.code}>
                    <th className="whitespace-nowrap pr-2 text-right font-medium text-slate-600">{row.name}</th>
                    {defs.map((col) => {
                      const cell = matrix.get(`${row.code}|${col.code}`)!
                      const diag = row.code === col.code
                      const active = pair && pair[0] === row.code && pair[1] === col.code
                      return (
                        <td key={col.code} className="p-0.5">
                          <button
                            disabled={diag || cell.r == null}
                            onClick={() => setPair([row.code, col.code])}
                            title={cell.r == null ? `n = ${cell.n}` : `${row.name} × ${col.name}: r = ${fmt(cell.r, 2)}, n = ${cell.n}`}
                            className={`flex h-10 w-10 items-center justify-center rounded text-[11px] tabular-nums ${active ? 'ring-2 ring-slate-900' : ''} ${diag ? 'bg-slate-100 text-slate-300' : ''}`}
                            style={!diag && cell.r != null ? { background: divergingColor(cell.r), color: Math.abs(cell.r) > 0.55 ? '#fff' : '#334155', opacity: cell.n >= SOLID_N ? 1 : 0.55 } : undefined}
                          >
                            {diag ? '' : cell.r == null ? <span className="text-slate-300">·</span> : fmt(cell.r, 2)}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="grid gap-4 xl:grid-cols-2">
          <div className="card">
            <h2 className="mb-2 font-semibold">Stärkste Zusammenhänge</h2>
            {strongest.length === 0 && <p className="text-sm text-slate-400">Noch zu wenige gemeinsame Messungen.</p>}
            <ul className="divide-y divide-slate-100 text-sm">
              {strongest.map(([k, v]) => {
                const [a, b] = k.split('|')
                return (
                  <li key={k}>
                    <button className="flex w-full items-center gap-2 py-1.5 text-left hover:text-brand-600" onClick={() => setPair([a, b])}>
                      <span className="inline-block h-3 w-3 rounded-sm" style={{ background: divergingColor(v.r!) }} />
                      <span className="flex-1">{name(a)} × {name(b)}</span>
                      <span className="tabular-nums">r = {fmt(v.r!, 2)}</span>
                      <span className="w-12 text-right text-xs text-slate-400">n = {v.n}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
          {pair && <PairScatter a={pair[0]} b={pair[1]} data={paired(pair[0], pair[1])} name={name} unit={(c) => seriesDefs.find((d) => d.code === c)?.unit ?? ''} />}
        </div>
      </section>
    </div>
  )
}

function PairScatter({ a, b, data, name, unit }: {
  a: string; b: string; data: { x: number; y: number; date: string }[]; name: (c: string) => string; unit: (c: string) => string
}) {
  const reg = linreg(data.map((d) => d.x), data.map((d) => d.y))
  const xs = data.map((d) => d.x)
  const line = reg ? [Math.min(...xs), Math.max(...xs)].map((x) => ({ x, fit: reg.a + reg.b * x })) : []
  const r = pearson(xs, data.map((d) => d.y))
  return (
    <div className="card">
      <h2 className="font-semibold">{name(a)} × {name(b)}</h2>
      <p className="mb-2 text-sm text-slate-500">r = {fmt(r, 2)} · n = {data.length}</p>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart margin={{ top: 8, right: 16, bottom: 16, left: 12 }}>
            <CartesianGrid stroke="#eef0f3" />
            <XAxis dataKey="x" type="number" domain={['auto', 'auto']} tick={{ fontSize: 12, fill: '#64748b' }} stroke="#cbd5e1"
              label={{ value: `${name(a)} ${unit(a)}`, position: 'insideBottom', offset: -10, fontSize: 12, fill: '#475569' }} />
            <YAxis dataKey="y" type="number" domain={['auto', 'auto']} tick={{ fontSize: 12, fill: '#64748b' }} stroke="#cbd5e1" width={56}
              label={{ value: `${name(b)} ${unit(b)}`, angle: -90, position: 'insideLeft', offset: -4, fontSize: 12, fill: '#475569', style: { textAnchor: 'middle' } }} />
            <Tooltip content={({ active, payload }) => {
              const p = payload?.[0]?.payload as { x: number; y: number; date?: string } | undefined
              if (!active || !p?.date) return null
              return (
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow">
                  <div className="text-xs text-slate-500">{formatDate(p.date)}</div>
                  <div>{name(a)}: <b>{fmt(p.x, 3)}</b></div>
                  <div>{name(b)}: <b>{fmt(p.y, 3)}</b></div>
                </div>
              )
            }} />
            <Scatter data={data} fill={SERIES_COLORS[0]} stroke="#fff" strokeWidth={2} isAnimationActive={false} />
            {reg && <Line data={line} dataKey="fit" stroke="#94a3b8" strokeDasharray="5 4" dot={false} isAnimationActive={false} legendType="none" />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
