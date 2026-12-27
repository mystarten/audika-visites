import type { Repo } from './repo.ts'
import type { ActionItem, Center, Indicator, Person, Question, Region, Visit } from '../types.ts'
import { type CenterStat, type Settings, buildCenterStat, buildSettings } from '../stats.ts'
import { type Period, periodFor } from '../period.ts'
import { latestCompleteMonth } from '../indicators.ts'

export const norm = (s: unknown) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()

/** Comparaison tolérante : sans accents, sans majuscules, ponctuation = espace (« nord est » = « NORD-EST », « ne 1 » = « NE-1 »). */
export const loose = (s: unknown) => norm(s).replace(/[^a-z0-9]+/g, ' ').trim()

export interface Ctx {
  now: Date
  settings: Settings
  period: Period
  regions: Region[]
  people: Person[]
  centers: Center[]
  questions: Question[]
  actions: ActionItem[]
  peopleById: Map<string, Person>
  regionsById: Map<string, Region>
  visitsByCenter: Map<string, Visit[]>
  /** Statistiques de tous les centres pour une fenêtre d'analyse (jours glissants ; 0 = tout). Mémoïsé. */
  stats(rangeDays: number): CenterStat[]
  statByCenterId(rangeDays: number): Map<string, CenterStat>
  rsOf(c: Center): Person | undefined
  regionOf(c: Center): Region | undefined
  sectorOf(c: Center): string
  indicatorCutoff(): Promise<string | null>
}

export async function buildCtx(repo: Repo, now: Date): Promise<Ctx> {
  const [core, visits, actions] = await Promise.all([repo.core(), repo.visits(), repo.actions()])
  const settings = buildSettings(core.settings)
  const peopleById = new Map(core.people.map((p) => [p.id, p]))
  const regionsById = new Map(core.regions.map((r) => [r.id, r]))
  const visitsByCenter = new Map<string, Visit[]>()
  for (const v of visits) {
    const l = visitsByCenter.get(v.center_id)
    if (l) l.push(v)
    else visitsByCenter.set(v.center_id, [v])
  }
  const memo = new Map<number, CenterStat[]>()
  const memoMap = new Map<number, Map<string, CenterStat>>()
  const stats = (range: number) => {
    let s = memo.get(range)
    if (!s) {
      s = core.centers.map((c) => buildCenterStat(c, visitsByCenter.get(c.id) ?? [], settings, now, range))
      memo.set(range, s)
    }
    return s
  }
  let cutoff: Promise<string | null> | undefined
  return {
    now,
    settings,
    period: periodFor(now, settings.cycle_days, settings.cycle_anchor),
    regions: core.regions,
    people: core.people,
    centers: core.centers,
    questions: [...core.questions].sort((a, b) => a.position - b.position),
    actions,
    peopleById,
    regionsById,
    visitsByCenter,
    stats,
    statByCenterId: (range) => {
      let m = memoMap.get(range)
      if (!m) {
        m = new Map(stats(range).map((s) => [s.center.id, s]))
        memoMap.set(range, m)
      }
      return m
    },
    rsOf: (c) => (c.rs_id ? peopleById.get(c.rs_id) : undefined),
    regionOf: (c) => {
      const rs = c.rs_id ? peopleById.get(c.rs_id) : undefined
      return rs?.region_id ? regionsById.get(rs.region_id) : undefined
    },
    sectorOf: (c) => (c.rs_id ? (peopleById.get(c.rs_id)?.sector_name ?? '') : ''),
    indicatorCutoff: () =>
      (cutoff ??= repo.recentIndicators().then((rows: Indicator[]) => {
        const months = [...new Set(rows.map((r) => r.month))].sort()
        return latestCompleteMonth(rows) ?? months[months.length - 1] ?? null
      })),
  }
}

export type Resolved<T> = { ok: true; values: T } | { ok: false; erreur: string; choix: string[] }

/** Retrouve un nom (région, secteur) à partir d'un texte approximatif : égalité, puis « contient ». */
export function resolveName(query: string, names: string[], kind: string): Resolved<string> {
  const q = loose(query)
  const exact = names.filter((n) => loose(n) === q)
  if (exact.length === 1) return { ok: true, values: exact[0] }
  const part = names.filter((n) => loose(n).includes(q))
  if (part.length === 1) return { ok: true, values: part[0] }
  if (part.length === 0) return { ok: false, erreur: `${kind} « ${query} » introuvable.`, choix: names }
  return { ok: false, erreur: `${kind} « ${query} » ambigu : plusieurs correspondances.`, choix: part }
}
