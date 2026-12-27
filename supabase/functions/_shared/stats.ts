import type { AnswerValue, Center, Question, Setting, Visit } from './types.ts'
import { addDays, calendarDaysBetween, inPeriod, periodFor } from './period.ts'
import { fmtShort } from './format.ts'

export interface IndicatorLabel {
  key: 'i1' | 'i2' | 'i3'
  label: string
  unit: string
}

/** strict = mois le plus récent du centre ; last_complete = dernier mois où l'indicateur est renseigné pour la grande majorité des centres */
export type IndicatorMonthRule = 'strict' | 'last_complete'

export interface Settings {
  indicator_labels: IndicatorLabel[]
  indicator_month_rule: IndicatorMonthRule
  cycle_days: number
  cycle_anchor: string
  good_pct: number
  warn_pct: number
}

export const DEFAULT_INDICATOR_LABELS: IndicatorLabel[] = [
  { key: 'i1', label: 'Indicateur 1', unit: '' },
  { key: 'i2', label: 'Indicateur 2', unit: '' },
  { key: 'i3', label: 'Indicateur 3', unit: '' },
]

export const DEFAULT_SETTINGS: Settings = {
  indicator_labels: DEFAULT_INDICATOR_LABELS,
  indicator_month_rule: 'last_complete',
  cycle_days: 7,
  cycle_anchor: '2026-01-05',
  good_pct: 80,
  warn_pct: 60,
}

export function buildSettings(rows: Setting[]): Settings {
  const s: any = { ...DEFAULT_SETTINGS }
  for (const r of rows) if (r.key in s && r.value != null) s[r.key] = r.value
  return s as Settings
}

export type Level = 'good' | 'ok' | 'low'

export const levelOf = (pct: number | null | undefined, s: Settings): Level | null =>
  pct == null ? null : pct >= s.good_pct ? 'good' : pct >= s.warn_pct ? 'ok' : 'low'

export const LEVEL_LABEL: Record<Level, string> = { good: 'Bon', ok: 'À surveiller', low: 'Critique' }

/** Valeur de réponse -> 0..1 (null si non répondu) */
export function normalize(q: Question, v: AnswerValue | undefined | null): number | null {
  if (v == null || v === '') return null
  const clamp = (x: number) => Math.max(0, Math.min(1, x))
  switch (q.type) {
    case 'boolean':
      return v ? 1 : 0
    case 'scale5':
      return clamp(Number(v) / 5)
    case 'scale10':
      return clamp(Number(v) / 10)
    case 'choice': {
      const o = q.options?.find((x) => x.key === v)
      return o ? clamp(o.score / 100) : null
    }
  }
  return null
}

/** Score 0-100 pondéré par le poids des questions actives (poids 0 = question exclue du score). */
export function computeScore(answers: Record<string, AnswerValue>, questions: Question[]): number | null {
  let sw = 0
  let sum = 0
  for (const q of questions) {
    if (!q.active || !(q.weight > 0)) continue
    const n = normalize(q, answers[q.id])
    if (n == null) continue
    sum += n * q.weight
    sw += q.weight
  }
  return sw ? (sum / sw) * 100 : null
}

/** Point faible : réponse dans le bas de l'échelle (note <= 40 %, "non", option sans point). */
export function weakPoints(v: Visit, questions: Question[]) {
  return questions.filter((q) => {
    const n = normalize(q, v.answers[q.id])
    return n != null && n <= 0.4
  })
}

/** Réponse lisible : "4/5", "7/10", "Oui", "Partiellement" */
export const answerLabel = (q: Question, v: AnswerValue | undefined) => {
  if (v == null || v === '') return '-'
  switch (q.type) {
    case 'boolean':
      return v ? 'Oui' : 'Non'
    case 'scale5':
      return `${v}/5`
    case 'scale10':
      return `${v}/10`
    case 'choice':
      return q.options?.find((o) => o.key === v)?.label ?? String(v)
  }
  return String(v)
}

/** Moyenne d'une question (avg en 0-100) dans l'unité naturelle de la question. */
export const fmtQAvg = (q: Question, avg: number | null) => {
  if (avg == null) return '-'
  if (q.type === 'scale5') return `${(avg / 20).toFixed(1).replace('.', ',')}/5`
  if (q.type === 'scale10') return `${(avg / 10).toFixed(1).replace('.', ',')}/10`
  return `${Math.round(avg)} %`
}

export const mean = (a: number[]): number | null => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)

/**
 * DÉFINITION UNIQUE du « score moyen » (0-100) : moyenne des scores des VISITES de la fenêtre d'analyse
 * (rangeDays jours glissants ; 0 = tout l'historique). Ce n'est pas une moyenne de moyennes de centres.
 * L'application et le serveur MCP utilisent cette même fonction.
 */
export const scoreMoyen = (visits: { score: number; visited_at: string }[], now: Date, rangeDays: number): number | null =>
  mean(inWindow(visits, now, rangeDays, 0).map((v) => v.score))

/** Visites dans la fenêtre [now - (k+1)*rangeDays, now - k*rangeDays] ; k = 0 fenêtre courante, k = 1 fenêtre précédente. */
export function inWindow<T extends { visited_at: string }>(visits: T[], now: Date, rangeDays: number, k = 0): T[] {
  if (rangeDays <= 0) return k === 0 ? visits : []
  const to = now.getTime() - k * rangeDays * 86400000
  const from = to - rangeDays * 86400000
  return visits.filter((v) => {
    const t = new Date(v.visited_at).getTime()
    return k === 0 ? t >= from : t >= from && t < to
  })
}

export interface CenterStat {
  center: Center
  visits: Visit[] // plus récentes d'abord
  last: Visit | null
  lastScore: number | null
  avg: number | null
  prevAvg: number | null
  trend: number | null
  count: number
  rangeVisits: Visit[]
  prevRangeVisits: Visit[]
  /** nombre de visites dans la période de visite en cours (>= 1 si doneNow) */
  visitsNow: number
  doneNow: boolean
  status: 'done' | 'todo' | 'late'
  daysSince: number | null
  spark: number[] // scores chronologiques (max 8)
}

export const STATUS_LABEL = { done: 'Fait', todo: 'À visiter', late: 'En retard' } as const

export function buildCenterStat(
  center: Center,
  visitsIn: Visit[],
  s: Settings,
  now: Date,
  rangeDays: number,
): CenterStat {
  const p = periodFor(now, s.cycle_days, s.cycle_anchor)
  // tri interne (plus récentes d'abord) : le résultat ne dépend pas de l'ordre fourni
  const visits = [...visitsIn].sort((a, b) => b.visited_at.localeCompare(a.visited_at))
  const last = visits[0] ?? null
  const rangeVisits = inWindow(visits, now, rangeDays, 0)
  const prevRangeVisits = inWindow(visits, now, rangeDays, 1)
  const avg = mean(rangeVisits.map((v) => v.score))
  const prevAvg = mean(prevRangeVisits.map((v) => v.score))
  const visitsNow = visits.filter((v) => inPeriod(v.visited_at, p)).length
  // « fait » : au moins une visite dans la période en cours. Un centre fait n'est jamais « à visiter ».
  const doneNow = visitsNow > 0
  const lateBefore = addDays(p.start, -s.cycle_days).getTime()
  const status: CenterStat['status'] = doneNow
    ? 'done'
    : last && new Date(last.visited_at).getTime() < lateBefore
      ? 'late'
      : 'todo'
  return {
    center,
    visits,
    last,
    lastScore: last ? last.score : null,
    avg,
    prevAvg,
    trend: avg != null && prevAvg != null ? avg - prevAvg : null,
    count: visits.length,
    rangeVisits,
    prevRangeVisits,
    visitsNow,
    doneNow,
    status,
    daysSince: last ? calendarDaysBetween(last.visited_at, now) : null,
    spark: visits
      .slice(0, 8)
      .map((v) => v.score)
      .reverse(),
  }
}

/**
 * Agrégat unique utilisé partout (écrans RS / région / national et outils MCP).
 * Invariants garantis (testés) :
 *  - coverage = done / centers * 100 ; todo = centers - done
 *  - visitsInPeriod >= done (un centre visité a au moins une visite ; deux visites du même centre comptent deux fois)
 *  - avg = moyenne des visites de la fenêtre d'analyse (scoreMoyen), pas une moyenne de moyennes
 */
export interface Agg {
  centers: number
  /** centres avec au moins une visite dans la période en cours */
  done: number
  /** centres sans visite dans la période en cours (= « à visiter » + « en retard ») */
  todo: number
  /** nombre de visites enregistrées dans la période en cours */
  visitsInPeriod: number
  coverage: number
  avg: number | null
  prevAvg: number | null
  delta: number | null
  low: number
  late: number
  visitsInRange: number
}

export function aggregate(stats: CenterStat[], s: Settings): Agg {
  const rv = stats.flatMap((c) => c.rangeVisits)
  const pv = stats.flatMap((c) => c.prevRangeVisits)
  const avg = mean(rv.map((v) => v.score))
  const prevAvg = mean(pv.map((v) => v.score))
  const done = stats.filter((c) => c.doneNow).length
  return {
    centers: stats.length,
    done,
    todo: stats.length - done,
    visitsInPeriod: stats.reduce((n, c) => n + c.visitsNow, 0),
    coverage: stats.length ? (done / stats.length) * 100 : 0,
    avg,
    prevAvg,
    delta: avg != null && prevAvg != null ? avg - prevAvg : null,
    low: stats.filter((c) => c.lastScore != null && c.lastScore < s.warn_pct).length,
    late: stats.filter((c) => c.status === 'late').length,
    visitsInRange: rv.length,
  }
}

export interface SeriesPoint {
  label: string
  value: number | null
  count: number
}

/** Score moyen par période de visite sur les n dernières périodes. */
export function periodSeries(visits: Visit[], s: Settings, now: Date, n = 8): SeriesPoint[] {
  const out: SeriesPoint[] = []
  for (let i = n - 1; i >= 0; i--) {
    const p = periodFor(addDays(now, -i * s.cycle_days), s.cycle_days, s.cycle_anchor)
    const vs = visits.filter((v) => inPeriod(v.visited_at, p))
    out.push({ label: fmtShort(p.start), value: mean(vs.map((v) => v.score)), count: vs.length })
  }
  return out
}

export interface QAvg {
  q: Question
  avg: number | null
  n: number
}

export function questionAverages(visits: Visit[], questions: Question[]): QAvg[] {
  return questions
    .filter((q) => q.active)
    .map((q) => {
      const vals: number[] = []
      for (const v of visits) {
        const n = normalize(q, v.answers[q.id])
        if (n != null) vals.push(n * 100)
      }
      return { q, avg: mean(vals), n: vals.length }
    })
}
