import { useEffect, useRef, useState } from 'react'
import { useLabData } from '../lib/data'

/** Multi-select dropdown for report years. No selection means all years. */
export default function YearFilter() {
  const { availableYears, years, setYears, allReports } = useLabData()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close) }
  }, [open])

  if (availableYears.length < 2) return null

  const counts = new Map<number, number>()
  for (const r of allReports) {
    const y = Number(r.report_date.slice(0, 4))
    counts.set(y, (counts.get(y) ?? 0) + 1)
  }
  const all = years.length === 0
  const label = all ? 'Alle Jahre' : years.length <= 3 ? years.join(', ') : `${years.length} Jahre`
  const toggle = (y: number) => setYears(years.includes(y) ? years.filter((x) => x !== y) : [...years, y])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-sm ${all ? 'border-slate-300 bg-white text-slate-700' : 'border-brand-500 bg-brand-50 font-medium text-brand-700'}`}
      >
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <rect x="3" y="4.5" width="14" height="12" rx="2" /><path d="M3 8.5h14M7 2.5v4M13 2.5v4" />
        </svg>
        {label}
        <svg viewBox="0 0 20 20" className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} fill="currentColor" aria-hidden="true">
          <path d="M5.5 7.5 10 12l4.5-4.5" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div role="listbox" aria-multiselectable="true"
          className="absolute right-0 z-30 mt-1 w-48 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-50">
            <input type="checkbox" checked={all} onChange={() => setYears([])} />
            <span className="flex-1 font-medium">Alle Jahre</span>
          </label>
          <div className="my-1 border-t border-slate-100" />
          {availableYears.map((y) => (
            <label key={y} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-50">
              <input type="checkbox" checked={years.includes(y)} onChange={() => toggle(y)} />
              <span className="flex-1">{y}</span>
              <span className="text-xs text-slate-400">{counts.get(y)} {counts.get(y) === 1 ? 'Bericht' : 'Berichte'}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
