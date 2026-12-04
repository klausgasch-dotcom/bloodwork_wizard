import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import ValueEditor from '../components/ValueEditor'
import ReportMetaForm from '../components/ReportMetaForm'
import { useLabData } from '../lib/data'
import { extractText, type OcrResult } from '../lib/ocr'
import { extractWithAi } from '../lib/extract'
import { matchAnalyte } from '../lib/catalog'
import { parseOcrText, plausibleUnit } from '../lib/ocrParse'
import { emptyRow, importPrevious, newKey, previousSummary, saveReport, type EditableRow, type ReportMeta } from '../lib/reports'
import { formatDate } from './Reports'
import { uploadOriginals } from '../lib/files'

type AiMode = 'images' | 'text' | 'off'

const cleanUnit = (u: string | null) => (u && !/^\s*[-–—]?\s*$/.test(u) ? u.trim() : null)

export default function NewReport() {
  const { catalog, byCode, aliases, reload } = useLabData()
  const navigate = useNavigate()
  const [files, setFiles] = useState<File[]>([])
  const [aiMode, setAiMode] = useState<AiMode>('images')
  const [phase, setPhase] = useState<'select' | 'working' | 'review'>('select')
  const [progress, setProgress] = useState<{ msg: string; frac: number }>({ msg: '', frac: 0 })
  const [ocr, setOcr] = useState<OcrResult | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [rows, setRows] = useState<EditableRow[]>([])
  const [meta, setMeta] = useState<ReportMeta>({
    report_date: new Date().toISOString().slice(0, 10), lab_name: '', title: '', notes: '', extraction_method: null,
  })
  const [saving, setSaving] = useState(false)
  const [takePrevious, setTakePrevious] = useState(true)
  const [keepOriginals, setKeepOriginalsState] = useState(() => {
    try { return localStorage.getItem('bw.keepOriginals') !== '0' } catch { return true }
  })
  const setKeepOriginals = (v: boolean) => {
    setKeepOriginalsState(v)
    try { localStorage.setItem('bw.keepOriginals', v ? '1' : '0') } catch { /* storage unavailable */ }
  }
  const [dragOver, setDragOver] = useState(false)

  const addFiles = (list: FileList | null) => {
    if (!list) return
    const accepted = [...list].filter((f) => f.type.startsWith('image/') || f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
    setFiles((prev) => [...prev, ...accepted])
  }

  function rowsFromOcr(text: string): EditableRow[] {
    return parseOcrText(text)
      .map((v) => ({ v, code: matchAnalyte(v.name, v.unit, null, catalog, aliases) }))
      // drop header/address noise: keep catalog matches, or lines that look like a lab row
      .filter(({ v, code }) => code || (plausibleUnit(v.unit) && (v.ref_low != null || v.ref_high != null)))
      .map(({ v, code }, i) => ({
        key: newKey(),
        analyte_code: code,
        raw_name: v.name, value: v.value, value_text: null, comparator: v.comparator, unit: v.unit,
        value_canonical: null, ref_low: v.ref_low, ref_high: v.ref_high, ref_text: v.ref_text, flag: v.flag, sort_order: i,
      }))
  }

  async function run() {
    setError(null)
    setWarnings([])
    setPhase('working')
    let result: OcrResult | null = null
    try {
      result = await extractText(files, (msg, frac) => setProgress({ msg, frac }))
      setOcr(result)
      if (aiMode === 'off') {
        const parsed = rowsFromOcr(result.text)
        setRows(parsed.length ? parsed : Array.from({ length: 5 }, (_, i) => emptyRow(i)))
        setWarnings(['Ohne KI wurden die Werte nur heuristisch aus dem erkannten Text gelesen. Bitte besonders sorgfältig prüfen.'])
        setMeta((m) => ({ ...m, extraction_method: `${result!.method}+regex` }))
        setPhase('review')
        return
      }
      const sendImages = aiMode === 'images'
      setProgress({ msg: sendImages ? 'KI-Auswertung mit Seitenbildern (Claude Haiku)…' : 'KI-Auswertung des Textes (Claude Haiku)…', frac: 1 })
      const ex = await extractWithAi(result.text, sendImages ? result.images.map(({ media_type, data }) => ({ media_type, data })) : [])
      setRows(
        ex.values.map((v, i) => ({
          key: newKey(),
          analyte_code: matchAnalyte(v.name, cleanUnit(v.unit), v.code, catalog, aliases),
          raw_name: v.name, value: v.value, value_text: v.value_text, comparator: v.comparator, unit: cleanUnit(v.unit),
          value_canonical: null, ref_low: v.ref_low, ref_high: v.ref_high, ref_text: v.ref_text, flag: v.flag, sort_order: i,
          previous: v.previous ?? [],
        })),
      )
      setWarnings(ex.warnings ?? [])
      setMeta((m) => ({
        ...m,
        report_date: ex.report_date && /^\d{4}-\d{2}-\d{2}$/.test(ex.report_date) ? ex.report_date : m.report_date,
        lab_name: ex.lab_name ?? '',
        title: ex.title ?? '',
        extraction_method: `${result!.method}${sendImages ? '+bild' : ''}+haiku`,
      }))
      setPhase('review')
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (result) {
        setError(`KI-Auswertung fehlgeschlagen: ${msg}. Die Werte wurden stattdessen heuristisch aus dem erkannten Text gelesen – bitte sorgfältig prüfen.`)
        const parsed = rowsFromOcr(result.text)
        setRows(parsed.length ? parsed : Array.from({ length: 5 }, (_, i) => emptyRow(i)))
        setMeta((m) => ({ ...m, extraction_method: `${result!.method}+regex` }))
        setPhase('review')
      } else {
        setError(msg)
        setPhase('select')
      }
    }
  }

  function manual() {
    setRows(Array.from({ length: 5 }, (_, i) => emptyRow(i)))
    setMeta((m) => ({ ...m, extraction_method: 'manuell' }))
    setPhase('review')
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const id = await saveReport(meta, rows, byCode)
      if (keepOriginals && files.length) {
        try { await uploadOriginals(id, files) }
        catch (e) { console.warn(e) /* report is saved; files can be added later on the report page */ }
      }
      if (takePrevious) {
        const source = `Befund vom ${formatDate(meta.report_date)}${meta.lab_name ? ` (${meta.lab_name})` : ''}`
        await importPrevious(rows, meta.report_date, source, byCode)
      }
      await reload()
      navigate(`/bericht/${id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Bericht einlesen</h1>
      {error && <div className="card border-red-200 bg-red-50 text-sm text-red-700">{error}</div>}

      {phase === 'select' && (
        <div className="card space-y-4">
          <label
            onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files) }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-10 text-center transition ${dragOver ? 'border-brand-500 bg-brand-50' : 'border-slate-300 hover:border-brand-500'}`}
          >
            <span className="text-lg font-medium">Dateien hierher ziehen oder klicken</span>
            <span className="mt-1 text-sm text-slate-500">PDF (digital oder gescannt), Fotos (JPG, PNG, HEIC je nach Browser). Mehrere Seiten = mehrere Dateien oder mehrere Fotos nacheinander.</span>
            <input type="file" className="hidden" multiple accept="application/pdf,image/*" onChange={(e) => addFiles(e.target.files)} />
          </label>
          <label className="btn-secondary w-full cursor-pointer sm:w-auto">
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M3 6.5h3l1.5-2h5l1.5 2h3v9H3z" /><circle cx="10" cy="11" r="3" />
            </svg>
            Foto aufnehmen
            <input type="file" className="hidden" accept="image/*" capture="environment" onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
          </label>
          {files.length > 0 && (
            <ul className="divide-y divide-slate-100 text-sm">
              {files.map((f, i) => (
                <li key={i} className="flex items-center justify-between py-1.5">
                  <span>{f.name} <span className="text-slate-400">({Math.round(f.size / 1024)} KB)</span></span>
                  <button className="text-slate-400 hover:text-red-600" onClick={() => setFiles(files.filter((_, j) => j !== i))}>✕</button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label className="label">KI-Auswertung (Claude Haiku)</label>
              <select className="input" value={aiMode} onChange={(e) => setAiMode(e.target.value as AiMode)}>
                <option value="images">Text + Seitenbilder (empfohlen, korrigiert OCR-Fehler)</option>
                <option value="text">Nur erkannter Text</option>
                <option value="off">Aus – nur Tesseract, alles bleibt im Browser</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={keepOriginals} onChange={(e) => setKeepOriginals(e.target.checked)} />
              Originaldateien privat speichern
            </label>
            <div className="flex flex-1 justify-end gap-2">
              <button className="btn-secondary" onClick={manual}>Manuell erfassen</button>
              <button className="btn-primary" disabled={!files.length} onClick={run}>Einlesen</button>
            </div>
          </div>
        </div>
      )}

      {phase === 'working' && (
        <div className="card space-y-3">
          <p className="text-sm text-slate-600">{progress.msg}</p>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full bg-brand-500 transition-all" style={{ width: `${Math.round(progress.frac * 100)}%` }} />
          </div>
          <p className="text-xs text-slate-400">Die Texterkennung läuft lokal im Browser. Nur bei aktivierter KI-Auswertung wird der erkannte Text (ggf. mit Seitenbildern) zur Strukturierung an Claude Haiku gesendet.</p>
        </div>
      )}

      {phase === 'review' && (
        <>
          <div className="card">
            <h2 className="mb-3 font-semibold">Berichtsdaten</h2>
            <ReportMetaForm meta={meta} setMeta={setMeta} />
            {ocr && (
              <p className="mt-3 text-xs text-slate-500">
                Texterkennung: {ocr.method === 'pdf-text' ? 'PDF-Textebene' : `Tesseract, Konfidenz ${Math.round(ocr.confidence)} %`} · {rows.filter((r) => r.raw_name).length} Werte erkannt
                {ocr.skippedBlankPages > 0 && ` · ${ocr.skippedBlankPages} leere Seite(n) übersprungen`}
              </p>
            )}
            {warnings.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-sm text-amber-700">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
            )}
          </div>
          <div className="card">
            <h2 className="mb-1 font-semibold">Werte prüfen</h2>
            <p className="mb-3 text-sm text-slate-500">Bitte mit dem Original abgleichen und korrigieren. Erst beim Speichern wird etwas abgelegt.</p>
            <ValueEditor rows={rows} setRows={setRows} catalog={catalog} />
            {(() => {
              const prev = previousSummary(rows, meta.report_date)
              if (!prev.count) return null
              return (
                <label className="mt-4 flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm">
                  <input type="checkbox" className="mt-0.5" checked={takePrevious} onChange={(e) => setTakePrevious(e.target.checked)} />
                  <span>
                    <b>{prev.count} Vorwerte</b> von {prev.dates.length} früheren Terminen ({prev.dates.map(formatDate).join(', ')}) als historische Messpunkte übernehmen.
                    <span className="block text-xs text-slate-500">Werte, die für diesen Tag schon in einem Bericht stehen, werden nicht doppelt angelegt. Ein später eingelesener Originalbericht ersetzt sie.</span>
                  </span>
                </label>
              )
            })()}
          </div>
          {ocr && (
            <details className="card">
              <summary className="cursor-pointer text-sm font-medium text-slate-600">Original &amp; erkannter Text anzeigen</summary>
              <div className="mt-3 grid gap-4 lg:grid-cols-2">
                <div className="space-y-2">{ocr.previews.map((src, i) => <img key={i} src={src} className="w-full rounded border" alt={`Seite ${i + 1}`} />)}</div>
                <pre className="max-h-[80vh] overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3 text-xs">{ocr.text}</pre>
              </div>
            </details>
          )}
          <div className="flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => { setPhase('select'); setRows([]); setOcr(null) }}>Verwerfen</button>
            <button className="btn-primary" disabled={saving || !meta.report_date} onClick={save}>{saving ? 'Speichere…' : 'Bericht speichern'}</button>
          </div>
        </>
      )}
    </div>
  )
}
