import { useEffect, useState } from 'react'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

interface Summary {
  overview: string
  highlights: { parameter: string; assessment: string; text: string }[]
  questions: string[]
  caveats: string[]
}

const tone: Record<string, string> = {
  'erhöht': 'pill-high', 'erniedrigt': 'pill-low', 'grenzwertig': 'pill-low',
  'verschlechtert': 'pill-high', 'verbessert': 'pill-ok', 'stabil auffällig': 'pill-low',
}

/** AI summary of one report (cached in report_summaries; generated on demand). */
export default function ReportSummary({ reportId }: { reportId: string }) {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [createdAt, setCreatedAt] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    supabase.from('report_summaries').select('content,created_at').eq('report_id', reportId).maybeSingle().then(({ data }) => {
      if (!alive) return
      setSummary((data?.content as Summary) ?? null)
      setCreatedAt(data?.created_at ?? null)
      setLoading(false)
    })
    return () => { alive = false }
  }, [reportId])

  const generate = async () => {
    setBusy(true); setError(null)
    const { data, error } = await supabase.functions.invoke('summarize-report', { body: { report_id: reportId } })
    setBusy(false)
    if (error) {
      const msg = error instanceof FunctionsHttpError ? (await error.context.json().catch(() => null))?.error : null
      setError(msg ?? error.message)
      return
    }
    setSummary(data.content as Summary)
    setCreatedAt(new Date().toISOString())
  }

  if (loading) return null
  return (
    <div className="card">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-semibold">KI-Zusammenfassung</h2>
        {createdAt && <span className="text-xs text-slate-400">erstellt {new Date(createdAt).toLocaleDateString('de-DE')}</span>}
        <button className="btn-secondary px-2.5 py-1" disabled={busy} onClick={generate}>
          {busy ? 'Erstelle…' : summary ? 'Neu erstellen' : 'Zusammenfassung erstellen'}
        </button>
      </div>
      {error && <p className="mb-2 text-sm text-red-600">{error}</p>}
      {!summary && !busy && (
        <p className="text-sm text-slate-500">
          Claude ordnet die Werte dieses Berichts im Vergleich zu früheren Messungen und Ihren Ereignissen ein und schlägt Fragen für das Arztgespräch vor.
          Dafür werden die Werte (ohne Namen) an die Anthropic-API gesendet.
        </p>
      )}
      {busy && <p className="text-sm text-slate-500">Das dauert meist 20–60 Sekunden…</p>}
      {summary && (
        <div className="space-y-3 text-sm">
          <p className="text-slate-700">{summary.overview}</p>
          {summary.highlights.length > 0 && (
            <ul className="space-y-1.5">
              {summary.highlights.map((h, i) => (
                <li key={i} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium">{h.parameter}</span>
                  <span className={tone[h.assessment] ?? 'pill-ok'}>{h.assessment}</span>
                  <span className="basis-full text-slate-600 sm:basis-auto sm:flex-1">{h.text}</span>
                </li>
              ))}
            </ul>
          )}
          {summary.questions.length > 0 && (
            <div>
              <h3 className="font-medium">Fragen für das Arztgespräch</h3>
              <ul className="list-disc pl-5 text-slate-600">{summary.questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
            </div>
          )}
          {summary.caveats.length > 0 && (
            <p className="text-xs text-slate-500">Hinweise: {summary.caveats.join(' · ')}</p>
          )}
          <p className="text-xs text-slate-400">KI-generiert, keine Diagnose. Bitte mit Ihrer Ärztin oder Ihrem Arzt besprechen.</p>
        </div>
      )}
    </div>
  )
}
