import type { ActionItem, AnswerValue, Center, Indicator, Person, Question, Region, Snapshot, Visit } from '../lib/types'
import { ORG, parseCities } from './cities'
import { DEFAULT_SETTINGS, computeScore, weakPoints } from '../lib/stats'
import { addDays, periodFor } from '../lib/period'
import { uid } from '../lib/format'

/** PRNG déterministe : mêmes centres/notes à chaque génération. */
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const FIRST = [
  'Camille', 'Julien', 'Sophie', 'Nicolas', 'Élodie', 'Thomas', 'Marine', 'Antoine', 'Laura', 'Maxime',
  'Claire', 'Romain', 'Aurélie', 'Kevin', 'Pauline', 'Sébastien', 'Émilie', 'Alexandre', 'Charlotte', 'Mathieu',
  'Julie', 'Vincent', 'Amandine', 'Guillaume', 'Marion', 'Benoît', 'Céline', 'Florian', 'Nathalie', 'Hugo',
  'Inès', 'Karim', 'Sandrine',
]
const LAST = [
  'Martin', 'Bernard', 'Dubois', 'Thomas', 'Robert', 'Richard', 'Petit', 'Durand', 'Leroy', 'Moreau',
  'Simon', 'Laurent', 'Lefebvre', 'Michel', 'Garcia', 'David', 'Bertrand', 'Roux', 'Vidal', 'Fournier',
  'Morel', 'Girard', 'André', 'Mercier', 'Dupont', 'Lambert', 'Bonnet', 'François', 'Martinez', 'Legrand',
  'Garnier', 'Faure', 'Rousseau',
]
const STREETS = [
  'rue de la République', 'avenue Jean Jaurès', 'place du Marché', 'boulevard Gambetta', 'rue Victor Hugo',
  'avenue de la Gare', 'rue Nationale', 'place de la Mairie', 'rue du Général de Gaulle', 'cours Mirabeau',
  'rue Pasteur', 'boulevard Carnot', 'rue des Écoles', 'avenue Foch',
]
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

export function generateSeed(now = new Date()): Snapshot {
  const r = rng(20260101)
  const gauss = () => (r() + r() + r() + r() - 2) / 0.58
  const iso = (d: Date) => d.toISOString()

  const regions: Region[] = []
  const people: Person[] = []
  const centers: Center[] = []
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
  people.push(admin)

  let n = 0
  const nextName = () => {
    const f = FIRST[n % FIRST.length]
    const l = LAST[(n * 7 + 3) % LAST.length]
    n++
    return `${f} ${l}`
  }

  const ctxByCenter = new Map<string, { sector: string; region: string }>()
  let codeN = 0
  const rsBias = new Map<string, number>()
  const rsDilig = new Map<string, number>()

  for (const def of ORG) {
    const region: Region = { id: uid(), name: def.name }
    regions.push(region)
    const rr: Person = {
      id: uid(),
      name: nextName(),
      email: null,
      role: 'RR',
      region_id: region.id,
      manager_id: null,
      sector_name: null,
      created_at: iso(now),
    }
    people.push(rr)
    for (const sec of def.sectors) {
      const rs: Person = {
        id: uid(),
        name: nextName(),
        email: null,
        role: 'RS',
        region_id: region.id,
        manager_id: rr.id,
        sector_name: sec.sector,
        created_at: iso(now),
      }
      people.push(rs)
      rsBias.set(rs.id, gauss() * 4)
      rsDilig.set(rs.id, 0.62 + r() * 0.33)

      const list =
        sec.sector === 'Paris'
          ? Array.from({ length: 20 }, (_, i) => ({
              city: i === 0 ? 'Paris 1er' : `Paris ${i + 1}e`,
              dep: '75',
              paris: true,
            }))
          : parseCities(sec.cities).map((c) => ({ ...c, paris: false }))
      for (const c of list) {
        const cid = uid()
        ctxByCenter.set(cid, { sector: sec.sector, region: def.name })
        codeN++
        centers.push({
          id: cid,
          code: `D${String(codeN).padStart(3, '0')}`,
          name: `Audika ${c.city}`,
          city: c.paris ? 'Paris' : c.city,
          department: c.dep,
          address: `${1 + Math.floor(r() * 90)} ${STREETS[Math.floor(r() * STREETS.length)]}`,
          rs_id: rs.id,
          active: true,
          created_at: iso(now),
        })
      }
    }
  }

  // --- Visites : 8 périodes d'historique + période en cours partielle
  const s = DEFAULT_SETTINGS
  const cur = periodFor(now, s.cycle_days, s.cycle_anchor)
  const visits: Visit[] = []
  const HISTORY = 8
  for (const c of centers) {
    const rsId = c.rs_id as string
    // qualité de base du centre (quelques centres durablement faibles pour la démo)
    let base = 76 + gauss() * 9 + (rsBias.get(rsId) ?? 0)
    if (r() < 0.07) base -= 22
    base = clamp(base, 35, 96)
    const dilig = rsDilig.get(rsId) ?? 0.8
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
      const q = clamp(base + gauss() * 5 + (HISTORY - k) * 0.25, 25, 99)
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
        snapshot: { center_code: c.code, sector: ctxByCenter.get(c.id)?.sector ?? null, region: ctxByCenter.get(c.id)?.region ?? null, indicators: null },
        score,
        comment: r() < 0.22 ? (score < 62 ? COMMENTS_LOW : COMMENTS_HIGH)[Math.floor(r() * 5)] : null,
        created_at: iso(t),
      })
    }
  }

  // --- Indicateurs fictifs : 12 mois jusqu'au mois courant (indicateur 3 souvent vide le dernier mois, comme le fichier test)
  const indicators: Indicator[] = []
  for (const c of centers) {
    const lvl = 30000 + r() * 160000
    const vol = 70 + r() * 130
    for (let k = 11; k >= 0; k--) {
      const d = new Date(now.getFullYear(), now.getMonth() - k, 1)
      const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
      indicators.push({
        id: `${c.code}|${month.slice(0, 7)}`,
        center_code: c.code as string,
        month,
        i1: Math.round(lvl * (0.7 + r() * 0.6)),
        i2: Math.round(vol * (0.7 + r() * 0.6)),
        i3: k === 0 ? (r() < 0.8 ? null : 1 + Math.floor(r() * 9)) : r() < 0.04 ? null : 1 + Math.floor(r() * 12),
      })
    }
  }
  // snapshot des indicateurs sur les visites de démo
  const lastInd = new Map<string, Indicator>()
  for (const i of indicators) lastInd.set(i.center_code, i)
  for (const v of visits) {
    const code = v.snapshot?.center_code
    const i = code ? lastInd.get(code) : undefined
    if (v.snapshot && i) v.snapshot.indicators = { month: i.month, i1: i.i1, i2: i.i2, i3: i.i3 }
  }

  // --- Quelques actions de démo sur des visites récentes à faible score
  const people_by_id = new Map(people.map((p) => [p.id, p]))
  const centerById = new Map(centers.map((c) => [c.id, c]))
  const recentLow = visits
    .filter((v) => v.score < 60 && now.getTime() - new Date(v.visited_at).getTime() < 28 * 86400000)
    .sort((a, b) => b.visited_at.localeCompare(a.visited_at))
    .slice(0, 22)
  const statuses: ActionItem['status'][] = ['open', 'open', 'in_progress', 'in_progress', 'done']
  const actions: ActionItem[] = recentLow.map((v, i) => {
    const c = centerById.get(v.center_id)!
    const rs = people_by_id.get(v.rs_id)!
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
      due_date: due.toISOString().slice(0, 10),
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
