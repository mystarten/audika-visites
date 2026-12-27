import type { ActionItem, AnswerValue, Indicator, Person, Question, Snapshot, Visit } from './types.ts'
import { DEFAULT_INDICATOR_LABELS, DEFAULT_SETTINGS, computeScore, weakPoints } from './stats.ts'
import { addDays, civil, isoDay, periodFor, zoned } from './period.ts'
import { uid } from './format.ts'
import { buildRows } from './importer.ts'
import { latestCompleteMonth, latestIndicators, snapshotOf } from './indicators.ts'

/**
 * Source de données de démonstration : structure (région, secteur, code centre) et indicateurs mensuels.
 * indicators.values[code][i] = [i1, i2, i3] pour le mois months[i] (ou null si le mois est absent).
 */
export interface DemoSource {
  centers: [region: string, sector: string, code: string][]
  indicators: { months: string[]; values: Record<string, ((number | null)[] | null)[]> }
}

/** PRNG déterministe : mêmes notes à chaque génération. */
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const COMMENTS_LOW = [
  'Vitrine à refaire, affiches périmées.',
  'Salle d\'attente encombrée, sanitaires à nettoyer.',
  'Accueil peu engageant, patient laissé en attente.',
  'Cabine d\'audiométrie non rangée, matériel à recalibrer.',
  'Agenda mal tenu, retards de rendez-vous en cascade.',
]
const COMMENTS_HIGH = [
  'Très belle tenue du centre, équipe impliquée.',
  'RAS, centre exemplaire.',
  'Excellent accueil, PLV en place.',
  'Équipe souriante, bonne ambiance.',
  'Centre propre et bien organisé.',
]

export const DEFAULT_QUESTIONS = (): Question[] => [
  {
    id: uid(),
    label: 'Accueil sympathique et professionnel',
    help: "Le/la réceptionniste est souriant(e), se présente, prend en charge le patient avec professionnalisme.",
    type: 'scale5',
    options: null,
    weight: 1,
    position: 1,
    active: true,
  },
  {
    id: uid(),
    label: 'Propreté du centre',
    help: "Accueil, salle d'attente, cabines, sanitaires : propre et rangé.",
    type: 'scale5',
    options: null,
    weight: 1,
    position: 2,
    active: true,
  },
  {
    id: uid(),
    label: 'Publicité affichée',
    help: 'Vitrine, PLV et affichages en place et à jour.',
    type: 'choice',
    options: [
      { key: 'yes', label: 'Oui', score: 100 },
      { key: 'partial', label: 'Partiellement', score: 50 },
      { key: 'no', label: 'Non', score: 0 },
    ],
    weight: 1,
    position: 3,
    active: true,
  },
  {
    id: uid(),
    label: "Stock d'aides auditives (AA) en prêt : chèques de caution vérifiés",
    help: 'Note de 1 à 10 : 10 = tous les dépôts de garantie sont en règle.',
    type: 'scale10',
    options: null,
    weight: 1,
    position: 4,
    active: true,
  },
  {
    id: uid(),
    label: "Respect de l'agenda ATRT",
    help: 'Agenda tenu conformément à la règle ATRT.',
    type: 'choice',
    options: [
      { key: 'yes_morning', label: 'Oui, Opps le matin majoritairement', score: 100 },
      { key: 'no', label: 'Non, à améliorer', score: 0 },
    ],
    weight: 1,
    position: 5,
    active: true,
  },
]

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))

/**
 * Base de départ : structure RÉELLE issue des fichiers fournis (681 centres, 34 secteurs, 5 régions, codes C...)
 * et leurs indicateurs de test. Responsables génériques (« RS E1-NORD »). L'historique de visites est FICTIF.
 */
export function generateDemo(now: Date, source: DemoSource): Snapshot {
  const r = rng(20260101)
  const gauss = () => (r() + r() + r() + r() - 2) / 0.58
  const iso = (d: Date) => d.toISOString()

  const base = {
    centers: source.centers.map(([region, sector, code]) => ({ region, sector, code })),
    ignored: 0,
    duplicates: [] as string[],
  }
  const months = source.indicators.months
  const indRows: { code: string; month: string; i1: number | null; i2: number | null; i3: number | null; region: string; sector: string }[] = []
  for (const [code, arr] of Object.entries(source.indicators.values)) {
    arr.forEach((v, i) => {
      if (v) indRows.push({ code, month: months[i] + '-01', i1: v[0], i2: v[1], i3: v[2], region: '', sector: '' })
    })
  }
  const rows = buildRows(base, { rows: indRows, ignored: 0 })
  const questions = DEFAULT_QUESTIONS()

  const admin: Person = {
    id: uid(),
    name: 'Administrateur (compte test)',
    email: null,
    role: 'ADMIN',
    region_id: null,
    manager_id: null,
    sector_name: null,
    created_at: iso(now),
  }
  const people = [admin, ...rows.people]
  const regions = rows.regions
  const centers = rows.centers
  const indicators: Indicator[] = rows.indicators

  const peopleById = new Map(people.map((p) => [p.id, p]))
  const regionName = new Map(regions.map((x) => [x.id, x.name]))
  const rsBias = new Map<string, number>()
  const rsDilig = new Map<string, number>()
  for (const p of people) {
    if (p.role !== 'RS') continue
    rsBias.set(p.id, gauss() * 4)
    rsDilig.set(p.id, 0.55 + r() * 0.3)
  }

  // dernier mois exploitable (même règle que l'app) pour figer les indicateurs dans les visites de démo
  const byCode = new Map<string, Indicator[]>()
  for (const i of indicators) {
    const l = byCode.get(i.center_code)
    if (l) l.push(i)
    else byCode.set(i.center_code, [i])
  }
  for (const l of byCode.values()) l.sort((a, b) => b.month.localeCompare(a.month))
  const g = latestCompleteMonth(indicators)
  const cutoff = { i1: g, i2: g, i3: g }

  // --- Visites FICTIVES : 6 périodes d'historique + période en cours partielle
  const s = DEFAULT_SETTINGS
  const cur = periodFor(now, s.cycle_days, s.cycle_anchor)
  const visits: Visit[] = []
  const HISTORY = 6
  for (const c of centers) {
    const rsId = c.rs_id as string
    const rs = peopleById.get(rsId)
    let baseQ = 76 + gauss() * 9 + (rsBias.get(rsId) ?? 0)
    if (r() < 0.07) baseQ -= 22
    baseQ = clamp(baseQ, 35, 96)
    const dilig = rsDilig.get(rsId) ?? 0.8
    const snapshot = {
      center_code: c.code,
      sector: rs?.sector_name ?? null,
      region: regionName.get(rs?.region_id ?? '') ?? null,
      indicators: snapshotOf(latestIndicators(byCode.get(c.code as string), DEFAULT_INDICATOR_LABELS, 'last_complete', cutoff)),
    }
    for (let k = HISTORY; k >= 0; k--) {
      const isCurrent = k === 0
      const p = isCurrent ? 0.38 * dilig : dilig
      if (r() > p) continue
      const start = addDays(cur.start, -k * s.cycle_days)
      const end = isCurrent ? now : addDays(start, s.cycle_days)
      const span = Math.max(end.getTime() - start.getTime(), 3600000)
      let t = new Date(start.getTime() + r() * span)
      if (!isCurrent) t.setHours(9 + Math.floor(r() * 9), Math.floor(r() * 60), 0, 0)
      if (t > now) t = new Date(now.getTime() - Math.floor(r() * 3600000))
      if (isCurrent && t < start) t = new Date(Math.max(start.getTime(), now.getTime() - 1000))
      const q = clamp(baseQ + gauss() * 5 + (HISTORY - k) * 0.25, 25, 99)
      const answers: Record<string, AnswerValue> = {}
      for (const qu of questions) {
        if (qu.type === 'boolean') answers[qu.id] = r() < (q + 8) / 100 ? 1 : 0
        else if (qu.type === 'scale5') answers[qu.id] = clamp(Math.round(q / 20 + gauss() * 0.7), 1, 5)
        else if (qu.type === 'scale10') answers[qu.id] = clamp(Math.round(q / 10 + gauss() * 1.3), 1, 10)
        else {
          const opts = qu.options ?? []
          const x = r()
          const pBest = q / 110
          answers[qu.id] = x < pBest ? opts[0].key : opts.length > 2 && x < pBest + 0.2 ? opts[1].key : opts[opts.length - 1].key
        }
      }
      const score = computeScore(answers, questions) ?? 0
      visits.push({
        id: uid(),
        center_id: c.id,
        rs_id: rsId,
        visited_by: rsId,
        visited_at: iso(t),
        answers,
        snapshot,
        score,
        comment: r() < 0.22 ? (score < 62 ? COMMENTS_LOW : COMMENTS_HIGH)[Math.floor(r() * 5)] : null,
        created_at: iso(t),
      })
    }
  }

  // --- Quelques actions de démo sur des visites récentes à faible score
  const centerById = new Map(centers.map((c) => [c.id, c]))
  const recentLow = visits
    .filter((v) => v.score < 60 && now.getTime() - new Date(v.visited_at).getTime() < 28 * 86400000)
    .sort((a, b) => b.visited_at.localeCompare(a.visited_at))
    .slice(0, 22)
  const statuses: ActionItem['status'][] = ['open', 'open', 'in_progress', 'in_progress', 'done']
  const actions: ActionItem[] = recentLow.map((v, i) => {
    const c = centerById.get(v.center_id)!
    const rs = peopleById.get(v.rs_id)!
    const rr = people.find((p) => p.role === 'RR' && p.region_id === rs.region_id)!
    const status = statuses[i % statuses.length]
    const weak = weakPoints(v, questions).map((q) => q.label)
    const created = new Date(new Date(v.visited_at).getTime() + 86400000)
    const due = addDays(created, 14)
    return {
      id: uid(),
      visit_id: v.id,
      center_id: c.id,
      created_by: rr.id,
      assigned_to: rs.id,
      message: `Score de ${(v.score / 20).toFixed(1).replace('.', ',')}/5 lors de la dernière visite. Points faibles : ${weak.join(', ') || 'score global bas'}. Merci de mettre en place un plan d'action.`,
      status,
      due_date: isoDay(due),
      rs_response:
        status === 'open' ? null : 'Point fait avec la responsable de centre, nettoyage et remise en place de la vitrine planifiés.',
      created_at: iso(created),
      updated_at: iso(created),
      resolved_at: status === 'done' ? iso(addDays(created, 6)) : null,
    }
  })

  return {
    regions,
    people,
    centers,
    questions,
    visits,
    actions,
    settings: Object.entries(DEFAULT_SETTINGS).map(([key, value]) => ({ key, value })),
    indicators,
  }
}

/** Tailles des 34 secteurs (5 régions) : seule la FORME de l'organisation est reprise, aucun libellé ni code réel. */
const SYNTHETIC_SHAPE: { region: string; prefix: string; sizes: number[] }[] = [
  { region: 'NORD-EST', prefix: 'NE', sizes: [23, 20, 19, 21, 16, 21, 19, 20] },
  { region: 'OUEST', prefix: 'OU', sizes: [21, 24, 20, 18, 22, 20] },
  { region: 'ÎLE-DE-FRANCE', prefix: 'IDF', sizes: [21, 21, 18, 23, 18, 2] },
  { region: 'SUD-EST', prefix: 'SE', sizes: [19, 25, 22, 21, 22, 21, 21] },
  { region: 'SUD-OUEST', prefix: 'SO', sizes: [22, 25, 18, 15, 24, 22, 17] },
]

/**
 * Source 100 % FICTIVE pour la base Supabase publique : régions génériques, secteurs « NE-1 », codes « C10001 »... (aucun code réel possible :
 * les vrais codes ont 4 chiffres, jusqu'à C9202), indicateurs tirés au hasard. Le dernier mois est volontairement incomplet
 * (indicateur 1 à 0, indicateur 3 vide) pour illustrer la règle du « dernier mois exploitable ».
 */
export function syntheticSource(now: Date): DemoSource {
  const r = rng(424242)
  const c = civil(now.getTime())
  const months: string[] = []
  for (let k = 11; k >= 0; k--) {
    const t = zoned(c.y, c.m - k, 1)
    const cc = civil(t.getTime())
    months.push(`${cc.y}-${String(cc.m).padStart(2, '0')}`)
  }
  const centers: DemoSource['centers'] = []
  const values: DemoSource['indicators']['values'] = {}
  let n = 0
  for (const reg of SYNTHETIC_SHAPE) {
    reg.sizes.forEach((size, i) => {
      for (let k = 0; k < size; k++) {
        const code = `C${10001 + n++}`
        centers.push([reg.region, `${reg.prefix}-${i + 1}`, code])
        const lvl = 30000 + r() * 160000
        const vol = 70 + r() * 130
        values[code] = months.map((_, m) => {
          const last = m === months.length - 1
          return [
            last ? 0 : Math.round(lvl * (0.7 + r() * 0.6)),
            Math.round(vol * (last ? 0.5 : 0.7 + r() * 0.6)),
            last ? null : r() < 0.04 ? null : 1 + Math.floor(r() * 12),
          ]
        })
      }
    })
  }
  return { centers, indicators: { months, values } }
}
