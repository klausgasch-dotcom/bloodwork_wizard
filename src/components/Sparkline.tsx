import type { SeriesPoint } from '../lib/types'

/** Tiny inline trend with reference band; highlights the point of `activeReportId`. */
export default function Sparkline({ points, activeReportId, width = 110, height = 28 }: {
  points: SeriesPoint[]; activeReportId?: string; width?: number; height?: number
}) {
  if (points.length < 2) return <span className="text-xs text-slate-300">–</span>
  const xs = points.map((p) => new Date(p.date).getTime())
  const vals = points.map((p) => p.value)
  const last = points[points.length - 1]
  const lo = last.refLow, hi = last.refHigh
  const minV = Math.min(...vals, lo ?? Infinity), maxV = Math.max(...vals, hi ?? -Infinity)
  const pad = (maxV - minV) * 0.1 || 1
  const y0 = minV - pad, y1 = maxV + pad
  const xMin = Math.min(...xs), xMax = Math.max(...xs)
  const sx = (x: number) => (xMax === xMin ? width / 2 : 3 + ((x - xMin) / (xMax - xMin)) * (width - 6))
  const sy = (v: number) => height - 3 - ((v - y0) / (y1 - y0)) * (height - 6)
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${sx(xs[i]).toFixed(1)},${sy(p.value).toFixed(1)}`).join(' ')
  return (
    <svg width={width} height={height} className="overflow-visible">
      {(lo != null || hi != null) && (
        <rect x={0} width={width} y={sy(hi ?? y1)} height={Math.max(0, sy(lo ?? y0) - sy(hi ?? y1))} className="fill-emerald-100" />
      )}
      <path d={path} className="fill-none stroke-brand-500" strokeWidth={1.5} />
      {points.map((p, i) => (
        <circle key={i} cx={sx(xs[i])} cy={sy(p.value)} r={p.reportId === activeReportId ? 3 : 1.8}
          className={p.reportId === activeReportId ? 'fill-brand-700' : 'fill-brand-500'} />
      ))}
    </svg>
  )
}
