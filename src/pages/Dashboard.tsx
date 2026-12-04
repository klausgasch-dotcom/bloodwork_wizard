import { Link } from 'react-router-dom'
import { useLabData } from '../lib/data'
import { approachingLimits, notableChanges, persistentAbnormal, targetStatus } from '../lib/insights'
import { valueStatus } from '../lib/status'
import { categoryOf } from '../lib/events'
import { fmt } from '../lib/units'
import { formatDate } from './Reports'
import type { ReactNode } from 'react'

export default function Dashboard() {
  const { reports, values, seriesDefs, series, targets, events, profile, allReports, setYears } = useLabData()

  if (!allReports.length) {
    return (
      <div className="card mx-auto max-w-xl py-10 text-center">
        <h1 className="text-xl font-semibold">Willkommen</h1>
        <p className="mt-2 text-slate-500">Lesen Sie Ihren ersten Laborbericht ein. PDF oder Foto genügt.</p>
        <Link to="/neu" className="btn-primary mt-5">Bericht einlesen</Link>
      </div>
    )
  }
  if (!reports.length) {
    return <div className="card">Keine Berichte in den gewählten Jahren. <button className="text-brand-600" onClick={() => setYears([])}>Alle Jahre anzeigen</button></div>
  }

  const real = reports.filter((r) => r.extraction_method !== 'vorwert')
  const latest = [...(real.length ? real : reports)].sort((a, b) => b.report_date.localeCompare(a.report_date))[0]
  const latestVals = values.filter((v) => v.report_id === latest.id)
  const latestHigh = latestVals.filter((v) => valueStatus(v) === 'high').length
  const latestLow = latestVals.filter((v) => valueStatus(v) === 'low').length

  const changes = notableChanges(seriesDefs, series).slice(0, 8)
  const persistent = persistentAbnormal(seriesDefs, series)
  const approaching = approachingLimits(seriesDefs, series)
  const goals = targetStatus(seriesDefs, series, targets)
  const recentEvents = [...events].sort((a, b) => b.event_date.localeCompare(a.event_date)).slice(0, 4)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Auf einen Blick</h1>
        <Link to="/export" className="btn-secondary">Arzt-Export</Link>
      </div>
      {(!profile?.sex || !profile?.birth_date) && (
        <div className="card border-amber-200 bg-amber-50 text-sm text-amber-800">
          Tipp: Tragen Sie im <Link to="/profil" className="underline">Profil</Link> Geschlecht und Geburtsdatum ein – dann werden eGFR und passende Standard-Referenzbereiche berechnet.
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Link to={`/bericht/${latest.id}`} className="card hover:border-brand-500">
          <div className="text-xs uppercase tracking-wide text-slate-400">Letzter Bericht</div>
          <div className="mt-1 text-xl font-semibold">{formatDate(latest.report_date)}</div>
          <div className="text-sm text-slate-600">{latest.title || 'Laborbericht'}{latest.lab_name ? ` · ${latest.lab_name}` : ''}</div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{latestVals.length} Werte</span>
            {latestHigh > 0 && <span className="pill-high">{latestHigh} erhöht</span>}
            {latestLow > 0 && <span className="pill-low">{latestLow} erniedrigt</span>}
          </div>
        </Link>
        <div className="card">
          <div className="text-xs uppercase tracking-wide text-slate-400">Datenbestand</div>
          <div className="mt-1 text-xl font-semibold">{reports.length} Berichte</div>
          <div className="text-sm text-slate-600">
            {formatDate(reports[0].report_date)} – {formatDate(reports[reports.length - 1].report_date)} · {seriesDefs.length} Parameter
          </div>
        </div>
        <div className="card">
          <div className="text-xs uppercase tracking-wide text-slate-400">Persönliche Ziele</div>
          {goals.length ? (
            <>
              <div className="mt-1 text-xl font-semibold">{goals.filter((g) => g.ok).length} von {goals.length} erreicht</div>
              <div className="text-sm text-slate-600">laut letztem Messwert</div>
            </>
          ) : <div className="mt-1 text-sm text-slate-500">Noch keine Ziele. Ziele legen Sie in den <Link to="/verlauf" className="text-brand-600">Verläufen</Link> fest.</div>}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Deutliche Veränderungen" hint="Letzter gegenüber vorherigem Messwert: ≥ 20 % Änderung oder Wechsel in/aus dem Referenzbereich.">
          {!changes.length && <Empty>Keine auffälligen Veränderungen.</Empty>}
          {changes.map((c) => (
            <Row key={c.def.code} code={c.def.code} name={c.def.name}>
              <span className="text-slate-500">{fmt(c.prev.value, c.def.decimals)} → </span>
              <b>{fmt(c.cur.value, c.def.decimals)}</b> <span className="text-xs text-slate-400">{c.def.unit}</span>
              <span className="ml-2 text-xs text-slate-500">{c.pct > 0 ? '▲' : '▼'} {fmt(Math.abs(c.pct), 0)} %</span>
              {c.crossed === 'out' && <span className="pill-high ml-2">jetzt außerhalb</span>}
              {c.crossed === 'in' && <span className="pill-ok ml-2">wieder im Bereich</span>}
            </Row>
          ))}
        </Section>

        <Section title="Dauerhaft auffällig" hint="In mindestens den letzten zwei Messungen außerhalb des Referenzbereichs.">
          {!persistent.length && <Empty>Nichts dauerhaft auffällig.</Empty>}
          {persistent.map((p) => (
            <Row key={p.def.code} code={p.def.code} name={p.def.name}>
              <span className={p.direction === 'high' ? 'pill-high' : 'pill-low'}>{p.direction === 'high' ? 'erhöht' : 'erniedrigt'}</span>
              <span className="ml-2 text-slate-600">{p.count}× in Folge, seit {formatDate(p.since)}</span>
            </Row>
          ))}
        </Section>

        <Section title="Trend Richtung Grenze" hint="Noch im Referenzbereich, aber der Trend der letzten Messungen erreicht die Grenze voraussichtlich innerhalb von 18 Monaten. Grobe lineare Schätzung.">
          {!approaching.length && <Empty>Keine Werte, die auf eine Grenze zulaufen.</Empty>}
          {approaching.map((a) => (
            <Row key={a.def.code} code={a.def.code} name={a.def.name}>
              <b>{fmt(a.last.value, a.def.decimals)}</b> <span className="text-xs text-slate-400">{a.def.unit}</span>
              <span className="ml-2 text-slate-600">{a.side === 'high' ? '↗ Obergrenze' : '↘ Untergrenze'} {fmt(a.limit, 3)} in ca. {Math.max(1, Math.round(a.months))} Mon.</span>
            </Row>
          ))}
        </Section>

        <Section title="Ziele & Ereignisse">
          {goals.map((g) => (
            <Row key={g.def.code} code={g.def.code} name={g.def.name}>
              {g.last ? <b>{fmt(g.last.value, g.def.decimals)}</b> : '–'}
              <span className="ml-1 text-xs text-slate-400">Ziel {g.target.target_low != null ? fmt(g.target.target_low, 3) : ''}{g.target.target_low != null && g.target.target_high != null ? '–' : ''}{g.target.target_low == null ? '≤ ' : ''}{g.target.target_high != null ? fmt(g.target.target_high, 3) : ' (min.)'}</span>
              {g.ok === true && <span className="pill-ok ml-2">erreicht</span>}
              {g.ok === false && <span className="pill-low ml-2">verfehlt</span>}
            </Row>
          ))}
          {recentEvents.map((e) => (
            <li key={e.id} className="flex items-center gap-2 py-1.5 text-sm">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: categoryOf(e.category).color }} />
              <span className="flex-1">{e.title}</span>
              <span className="text-xs text-slate-400">{formatDate(e.event_date)}</span>
            </li>
          ))}
          {!goals.length && !recentEvents.length && <Empty>Noch keine Ziele oder <Link to="/ereignisse" className="text-brand-600">Ereignisse</Link>.</Empty>}
        </Section>
      </div>
    </div>
  )
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="card">
      <h2 className="font-semibold">{title}</h2>
      {hint && <p className="mb-2 text-xs text-slate-500">{hint}</p>}
      <ul className="divide-y divide-slate-100">{children}</ul>
    </div>
  )
}
function Row({ code, name, children }: { code: string; name: string; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-1 py-1.5 text-sm">
      <Link to={`/verlauf?c=${code}`} className="mr-2 min-w-[10rem] font-medium hover:text-brand-600">{name}</Link>
      {children}
    </li>
  )
}
function Empty({ children }: { children: ReactNode }) {
  return <li className="py-1.5 text-sm text-slate-400">{children}</li>
}
