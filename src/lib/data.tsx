import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import { defaultRange, loadAliases, loadCatalog, type Alias } from './catalog'
import { DERIVED, type ReportValues } from './derived'
import type { Analyte, LabEvent, LabReport, LabValue, Profile, SeriesDef, SeriesPoint, UserTarget } from './types'
import { factorFor, toCanonical } from './units'

export interface LabData {
  loading: boolean
  error: string | null
  catalog: Analyte[]
  byCode: Map<string, Analyte>
  aliases: Alias[]
  profile: Profile | null
  /** reports/values within the selected years (all if no year is selected) */
  reports: LabReport[]
  values: (LabValue & { report_id: string })[]
  /** unfiltered, e.g. for opening a report directly */
  allReports: LabReport[]
  allValues: (LabValue & { report_id: string })[]
  availableYears: number[]
  /** selected report years; empty = all */
  years: number[]
  setYears: (years: number[]) => void
  events: LabEvent[]
  /** personal targets by code */
  targets: Map<string, UserTarget>
  membership: { isMember: boolean; isAdmin: boolean; requested: boolean }
  /** time series per code (catalog + derived), sorted by date */
  series: Map<string, SeriesPoint[]>
  /** all series that have at least one point */
  seriesDefs: SeriesDef[]
  reload: () => Promise<void>
}

const Ctx = createContext<LabData | null>(null)

const numOrNull = (v: unknown) => (v == null ? null : Number(v))

const YEARS_KEY = 'bw.years'
function readYears(): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(YEARS_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => Number.isInteger(x)) : []
  } catch { return [] }
}

export function LabDataProvider({ children }: { children: ReactNode }) {
  const [years, setYearsState] = useState<number[]>(readYears)
  const setYears = useCallback((y: number[]) => {
    const sorted = [...new Set(y)].sort((a, b) => a - b)
    setYearsState(sorted)
    try { localStorage.setItem(YEARS_KEY, JSON.stringify(sorted)) } catch { /* storage unavailable */ }
  }, [])
  const [state, setState] = useState<{
    loading: boolean; error: string | null; catalog: Analyte[]; aliases: Alias[]; profile: Profile | null
    reports: LabReport[]; values: (LabValue & { report_id: string })[]
    events: LabEvent[]; targets: Map<string, UserTarget>
    membership: { isMember: boolean; isAdmin: boolean; requested: boolean }
  }>({
    loading: true, error: null, catalog: [], aliases: [], profile: null, reports: [], values: [],
    events: [], targets: new Map(), membership: { isMember: false, isAdmin: false, requested: false },
  })

  const reload = useCallback(async () => {
    try {
      const { data: auth } = await supabase.auth.getUser()
      const uid = auth.user?.id ?? ''
      const [{ data: member }, { data: request }] = await Promise.all([
        supabase.from('bw_members').select('role').eq('user_id', uid).maybeSingle(),
        supabase.from('bw_access_requests').select('user_id').eq('user_id', uid).maybeSingle(),
      ])
      const membership = { isMember: !!member, isAdmin: member?.role === 'admin', requested: !!request }
      if (!member) {
        setState((s) => ({ ...s, loading: false, error: null, membership }))
        return
      }
      const [eventsRes, targetsRes] = await Promise.all([
        supabase.from('lab_events').select('id,event_date,end_date,title,category,notes').order('event_date'),
        supabase.from('user_targets').select('code,target_low,target_high,note'),
      ])
      const targets = new Map<string, UserTarget>(
        (targetsRes.data ?? []).map((t) => [t.code, { ...t, target_low: numOrNull(t.target_low), target_high: numOrNull(t.target_high) }]),
      )
      const [catalog, aliases, profileRes, reportsRes, valuesRes] = await Promise.all([
        loadCatalog(),
        loadAliases(),
        supabase.from('profiles').select('id,display_name,sex,birth_date').eq('id', uid).maybeSingle(),
        supabase.from('lab_reports').select('*').order('report_date', { ascending: true }),
        supabase.from('lab_values').select('*').order('sort_order').limit(20000),
      ])
      if (reportsRes.error) throw reportsRes.error
      if (valuesRes.error) throw valuesRes.error
      const values = (valuesRes.data ?? []).map((v) => ({
        ...v,
        value: numOrNull(v.value),
        value_canonical: numOrNull(v.value_canonical),
        ref_low: numOrNull(v.ref_low),
        ref_high: numOrNull(v.ref_high),
      }))
      setState({
        loading: false, error: null, catalog, aliases,
        profile: (profileRes.data as Profile) ?? null,
        reports: reportsRes.data ?? [], values,
        events: (eventsRes.data ?? []) as LabEvent[], targets, membership,
      })
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : String(e) }))
    }
  }, [])

  useEffect(() => { void reload() }, [reload])

  const availableYears = useMemo(
    () => [...new Set(state.reports.map((r) => Number(r.report_date.slice(0, 4))))].sort((a, b) => b - a),
    [state.reports],
  )
  // ignore selected years that no longer exist (e.g. after deleting reports)
  const activeYears = useMemo(() => years.filter((y) => availableYears.includes(y)), [years, availableYears])
  const filtered = useMemo(() => {
    if (!activeYears.length) return { reports: state.reports, values: state.values }
    const reports = state.reports.filter((r) => activeYears.includes(Number(r.report_date.slice(0, 4))))
    const ids = new Set(reports.map((r) => r.id))
    return { reports, values: state.values.filter((v) => ids.has(v.report_id)) }
  }, [state.reports, state.values, activeYears])

  const derivedState = useMemo(
    () => buildSeries(state.catalog, state.profile, filtered.reports, filtered.values),
    [state.catalog, state.profile, filtered],
  )

  const value: LabData = {
    ...state, ...filtered, ...derivedState, reload,
    allReports: state.reports, allValues: state.values,
    availableYears, years: activeYears, setYears,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLabData(): LabData {
  const v = useContext(Ctx)
  if (!v) throw new Error('useLabData outside provider')
  return v
}

function rangeToCanonical(a: Analyte, unit: string | null, lo: number | null, hi: number | null): [number | null, number | null] {
  const f = factorFor(a, unit ?? a.unit)
  if (f === undefined) return [null, null]
  return [toCanonical(a, lo, unit ?? a.unit), toCanonical(a, hi, unit ?? a.unit)]
}

export function statusOf(value: number, lo: number | null, hi: number | null): 'low' | 'high' | 'ok' | 'unknown' {
  if (lo == null && hi == null) return 'unknown'
  if (lo != null && value < lo) return 'low'
  if (hi != null && value > hi) return 'high'
  return 'ok'
}

function buildSeries(catalog: Analyte[], profile: Profile | null, reports: LabReport[], values: LabData['values']) {
  const byCode = new Map(catalog.map((a) => [a.code, a]))
  const series = new Map<string, SeriesPoint[]>()
  const byReport = new Map<string, LabData['values']>()
  for (const v of values) {
    const list = byReport.get(v.report_id) ?? []
    list.push(v)
    byReport.set(v.report_id, list)
  }
  const push = (code: string, p: SeriesPoint) => {
    const list = series.get(code) ?? []
    list.push(p)
    series.set(code, list)
  }

  // analytes measured in a real report on a given date; "Vorwert" reports must not duplicate them
  const realOnDate = new Set<string>()
  for (const r of reports) {
    if (r.extraction_method === 'vorwert') continue
    for (const v of byReport.get(r.id) ?? []) if (v.analyte_code) realOnDate.add(`${r.report_date}|${v.analyte_code}`)
  }

  for (const r of reports) {
    const isPrev = r.extraction_method === 'vorwert'
    const rv: ReportValues = {}
    for (const v of byReport.get(r.id) ?? []) {
      if (!v.analyte_code || v.value_canonical == null) continue
      const a = byCode.get(v.analyte_code)
      if (!a || rv[a.code] != null) continue // one value per analyte and report
      if (isPrev && realOnDate.has(`${r.report_date}|${a.code}`)) continue
      let [lo, hi] = rangeToCanonical(a, v.unit, v.ref_low, v.ref_high)
      if (lo == null && hi == null) [lo, hi] = defaultRange(a, profile)
      rv[a.code] = v.value_canonical
      push(a.code, {
        date: r.report_date, reportId: r.id, value: v.value_canonical,
        refLow: lo, refHigh: hi, comparator: v.comparator, flag: v.flag,
      })
    }
    for (const d of DERIVED) {
      const val = d.compute(rv, { profile, date: r.report_date })
      if (val == null || !Number.isFinite(val)) continue
      push(d.code, { date: r.report_date, reportId: r.id, value: val, refLow: d.refLow, refHigh: d.refHigh, comparator: null, flag: null })
    }
  }

  const seriesDefs: SeriesDef[] = []
  for (const a of catalog) {
    if (series.has(a.code)) {
      seriesDefs.push({ code: a.code, name: a.name, unit: a.unit, category: a.category, decimals: a.decimals, derived: false, description: a.description ?? undefined })
    }
  }
  for (const d of DERIVED) {
    if (series.has(d.code)) {
      seriesDefs.push({ code: d.code, name: d.name, unit: d.unit, category: d.category, decimals: d.decimals, derived: true, description: d.description })
    }
  }
  return { byCode, series, seriesDefs }
}
