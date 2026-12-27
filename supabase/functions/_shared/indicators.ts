import type { Indicator } from './types.ts'
import type { IndicatorLabel, IndicatorMonthRule } from './stats.ts'

export type IndicatorKey = 'i1' | 'i2' | 'i3'

export interface IndicatorView {
  key: IndicatorKey
  label: string
  unit: string
  value: number | null
  /** mois d'où vient la valeur affichée */
  month: string | null
  /** si rien à ce mois : dernière valeur connue plus ancienne */
  fallback: { value: number; month: string } | null
}

export interface IndicatorsLatest {
  /** mois de référence affiché (le plus récent parmi les valeurs affichées) */
  month: string | null
  items: IndicatorView[]
}

/** Pour chaque indicateur : dernier mois où la valeur est renseignée (non vide et non nulle) pour au moins `minShare` des centres. */
export function usableMonths(rows: Indicator[], minShare = 0.1): Record<IndicatorKey, string | null> {
  const total = new Map<string, number>()
  const good: Record<IndicatorKey, Map<string, number>> = { i1: new Map(), i2: new Map(), i3: new Map() }
  for (const r of rows) {
    total.set(r.month, (total.get(r.month) ?? 0) + 1)
    for (const k of ['i1', 'i2', 'i3'] as const) {
      if (r[k] != null && r[k] !== 0) good[k].set(r.month, (good[k].get(r.month) ?? 0) + 1)
    }
  }
  const out: Record<IndicatorKey, string | null> = { i1: null, i2: null, i3: null }
  for (const k of ['i1', 'i2', 'i3'] as const) {
    for (const [m, t] of total) {
      if ((good[k].get(m) ?? 0) / t >= minShare && (out[k] == null || m > out[k]!)) out[k] = m
    }
  }
  return out
}

/**
 * Règle "strict" : on n'affiche que le mois le plus récent du centre ; si un indicateur est vide ce mois-là,
 * "non disponible" + dernière valeur connue en petit.
 * Règle "last_complete" : pour chaque indicateur, on ignore les mois postérieurs au dernier mois exploitable
 * (mois incomplet : valeurs à 0 ou vides pour presque tous les centres).
 * @param rows lignes du centre, triées du plus récent au plus ancien
 */
export function latestIndicators(
  rows: Indicator[] | undefined,
  labels: IndicatorLabel[],
  rule: IndicatorMonthRule = 'strict',
  cutoff?: Record<IndicatorKey, string | null>,
): IndicatorsLatest {
  const items: IndicatorView[] = labels.map((l) => {
    let pool = rows ?? []
    if (rule === 'last_complete' && cutoff) {
      const c = cutoff[l.key]
      pool = c ? pool.filter((r) => r.month <= c) : []
    }
    const top = pool[0]
    const value = top ? top[l.key] : null
    let fallback: IndicatorView['fallback'] = null
    if (value == null) {
      const older = pool.slice(1).find((r) => r[l.key] != null)
      if (older) fallback = { value: older[l.key] as number, month: older.month }
    }
    return { key: l.key, label: l.label, unit: l.unit, value, month: top?.month ?? null, fallback }
  })
  const months = items.map((i) => i.month).filter(Boolean) as string[]
  return { month: months.length ? months.sort()[months.length - 1] : null, items }
}

export const snapshotOf = (latest: IndicatorsLatest) => ({
  month: latest.month,
  i1: latest.items.find((i) => i.key === 'i1')?.value ?? null,
  i2: latest.items.find((i) => i.key === 'i2')?.value ?? null,
  i3: latest.items.find((i) => i.key === 'i3')?.value ?? null,
  months: {
    i1: latest.items.find((i) => i.key === 'i1')?.month ?? null,
    i2: latest.items.find((i) => i.key === 'i2')?.month ?? null,
    i3: latest.items.find((i) => i.key === 'i3')?.month ?? null,
  },
})

/** Dernier mois où TOUS les indicateurs sont exploitables (renseignés et non nuls pour au moins minShare des centres). */
export function latestCompleteMonth(rows: Indicator[], minShare = 0.1): string | null {
  const total = new Map<string, number>()
  const good = new Map<string, number>()
  for (const r of rows) {
    total.set(r.month, (total.get(r.month) ?? 0) + 1)
    if (r.i1 != null && r.i1 !== 0 && r.i2 != null && r.i2 !== 0 && r.i3 != null && r.i3 !== 0) {
      good.set(r.month, (good.get(r.month) ?? 0) + 1)
    }
  }
  let best: string | null = null
  for (const [m, t] of total) if ((good.get(m) ?? 0) / t >= minShare && (!best || m > best)) best = m
  return best
}
