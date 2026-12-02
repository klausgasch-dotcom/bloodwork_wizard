// Categorical slots in fixed order (validated reference palette, light mode). Never cycled: max 8 series.
export const SERIES_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
export const MAX_SERIES = SERIES_COLORS.length

/** Diverging blue (−1) → gray (0) → red (+1) for correlation coefficients. */
export function divergingColor(r: number): string {
  const t = Math.max(-1, Math.min(1, r))
  const neutral = [241, 243, 245]
  const pos = [200, 55, 55]
  const neg = [37, 99, 200]
  const target = t >= 0 ? pos : neg
  const k = Math.abs(t) ** 0.8
  const c = neutral.map((n, i) => Math.round(n + (target[i] - n) * k))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}
