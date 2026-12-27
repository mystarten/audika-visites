import { test } from 'node:test'
import assert from 'node:assert/strict'
import { periodFor, inPeriod, calendarDaysBetween, isoDay, addDays } from '../supabase/functions/_shared/period.ts'
import { relDays, fmtDate } from '../supabase/functions/_shared/format.ts'
import {
  DEFAULT_SETTINGS, aggregate, buildCenterStat, computeScore, levelOf, mean, scoreMoyen, weakPoints,
  type CenterStat,
} from '../supabase/functions/_shared/stats.ts'
import { DEFAULT_QUESTIONS } from '../supabase/functions/_shared/demo.ts'
import type { Center, Visit } from '../supabase/functions/_shared/types.ts'

const S = DEFAULT_SETTINGS
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

test('périodes : calculées en heure de Paris, quel que soit le fuseau de la machine', () => {
  // lundi 30/11/2026 midi UTC : la semaine commence lundi 00:00 Paris = dimanche 23:00 UTC (hiver)
  const p = periodFor(new Date('2026-11-30T12:00:00Z'), 7, S.cycle_anchor)
  assert.equal(p.start.toISOString(), '2026-11-29T23:00:00.000Z')
  assert.equal(p.end.toISOString(), '2026-12-06T23:00:00.000Z')
  // été : UTC+2
  assert.equal(periodFor(new Date('2026-06-01T10:00:00Z'), 7, S.cycle_anchor).start.toISOString(), '2026-05-31T22:00:00.000Z')
  // frontière : dimanche 23:59:59 Paris est dans la période précédente, lundi 00:00:00 Paris dans la nouvelle
  const before = periodFor(new Date('2026-11-29T22:59:59Z'), 7, S.cycle_anchor)
  const after = periodFor(new Date('2026-11-29T23:00:00Z'), 7, S.cycle_anchor)
  assert.equal(after.index, before.index + 1)
  assert.ok(inPeriod('2026-11-29T22:59:59Z', before) && !inPeriod('2026-11-29T22:59:59Z', after))
})

test('dates : jours calendaires en heure de Paris ("hier" après minuit, pas "aujourd\'hui")', () => {
  const now = new Date('2026-11-29T23:30:00Z') // lundi 00:30 Paris
  assert.equal(relDays('2026-11-29T21:00:00Z', now), 'hier') // dimanche 22:00 Paris
  assert.equal(relDays('2026-11-29T23:10:00Z', now), "aujourd'hui")
  assert.equal(calendarDaysBetween('2026-11-20T12:00:00Z', now), 10)
  assert.equal(fmtDate('2026-11-29T23:30:00Z'), '30/11/2026')
  assert.equal(isoDay(new Date('2026-11-29T23:30:00Z')), '2026-11-30')
  assert.equal(isoDay(addDays(new Date('2026-11-29T23:30:00Z'), 14)), '2026-12-14')
})

test('score : moyenne pondérée sur 100, niveaux et points faibles', () => {
  const q = DEFAULT_QUESTIONS()
  const [accueil, proprete, pub, stock, agenda] = q
  const answers = { [accueil.id]: 4, [proprete.id]: 5, [pub.id]: 'partial', [stock.id]: 7, [agenda.id]: 'no' }
  const score = computeScore(answers, q)!
  assert.ok(Math.abs(score - 60) < 1e-9, `score ${score}`) // (0.8 + 1 + 0.5 + 0.7 + 0) / 5
  assert.equal(levelOf(score, S), 'ok')
  assert.equal(levelOf(59.9, S), 'low')
  assert.equal(levelOf(80, S), 'good')
  const v = { answers } as unknown as Visit
  assert.deepEqual(weakPoints(v, q).map((x) => x.id), [agenda.id])
  // une question de poids 0 est exclue du score
  const q0 = q.map((x) => (x.id === agenda.id ? { ...x, weight: 0 } : x))
  assert.ok(Math.abs(computeScore(answers, q0)! - 75) < 1e-9)
})

function dataset(seed: number, now: Date, nCenters = 60) {
  const r = rng(seed)
  const centers: Center[] = Array.from({ length: nCenters }, (_, i) => ({
    id: `c${i}`, code: `C${10001 + i}`, name: `C${10001 + i}`, city: '', department: '', address: null, rs_id: 'rs', active: true, created_at: '',
  }))
  const visits: Visit[] = []
  for (const c of centers) {
    const n = Math.floor(r() * 9)
    for (let k = 0; k < n; k++) {
      const t = new Date(now.getTime() - r() * 70 * 86400000)
      visits.push({
        id: `v${visits.length}`, center_id: c.id, rs_id: 'rs', visited_by: 'rs', visited_at: t.toISOString(),
        answers: {}, snapshot: null, score: Math.round(r() * 1000) / 10, comment: null, created_at: t.toISOString(),
      })
    }
  }
  return { centers, visits }
}
const byCenter = (visits: Visit[]) => {
  const m = new Map<string, Visit[]>()
  for (const v of visits) (m.get(v.center_id) ?? m.set(v.center_id, []).get(v.center_id)!).push(v)
  return m
}
const stats = (centers: Center[], visits: Visit[], now: Date, range: number): CenterStat[] => {
  const m = byCenter(visits)
  return centers.map((c) => buildCenterStat(c, m.get(c.id) ?? [], S, now, range))
}
const NOWS = ['2026-11-30T09:00:00Z', '2026-11-29T23:30:00Z', '2026-12-02T15:00:00Z', '2026-06-03T08:00:00Z'].map((x) => new Date(x))

test('invariants : couverture, visites de la période, « à visiter » (données aléatoires, plusieurs dates)', () => {
  for (const now of NOWS)
    for (const seed of [1, 2, 3, 4, 5]) for (const range of [28, 84, 0]) {
      const { centers, visits } = dataset(seed, now)
      const st = stats(centers, visits, now, range)
      const agg = aggregate(st, S)
      const p = periodFor(now, S.cycle_days, S.cycle_anchor)
      const inP = visits.filter((v) => inPeriod(v.visited_at, p))
      const doneIds = new Set(inP.map((v) => v.center_id))
      // couverture = centres distincts visités / centres
      assert.equal(agg.done, doneIds.size)
      assert.equal(agg.todo, centers.length - doneIds.size)
      assert.ok(Math.abs(agg.coverage - (doneIds.size / centers.length) * 100) < 1e-9)
      // compteur de visites cohérent avec la couverture
      assert.equal(agg.visitsInPeriod, inP.length)
      assert.ok(agg.visitsInPeriod >= agg.done)
      // un centre visité dans la période n'est JAMAIS « à visiter » ni « en retard »
      for (const s of st) {
        assert.equal(s.doneNow, doneIds.has(s.center.id))
        assert.equal(s.status === 'done', s.doneNow)
        if (s.doneNow) assert.equal(s.status, 'done')
        else assert.ok(s.status === 'todo' || s.status === 'late')
      }
      assert.equal(st.filter((s) => s.status === 'todo').length + st.filter((s) => s.status === 'late').length, agg.todo)
    }
})

test('score moyen : UNE définition (moyenne des visites de la fenêtre), pas une moyenne de moyennes', () => {
  for (const now of NOWS) {
    const { centers, visits } = dataset(7, now)
    for (const range of [28, 84, 0]) {
      const st = stats(centers, visits, now, range)
      const agg = aggregate(st, S)
      const expected = mean(visits.filter((v) => range === 0 || now.getTime() - new Date(v.visited_at).getTime() <= range * 86400000).map((v) => v.score))
      assert.equal(agg.avg == null, expected == null)
      if (expected != null) assert.ok(Math.abs(agg.avg! - expected) < 1e-9, `${agg.avg} vs ${expected}`)
      const sm = scoreMoyen(visits, now, range)
      assert.equal(sm == null, agg.avg == null)
      if (sm != null) assert.ok(Math.abs(sm - agg.avg!) < 1e-9)
    }
  }
  // agrégat d'un ensemble = agrégat de l'union (région = somme des secteurs)
  const now = NOWS[0]
  const { centers, visits } = dataset(9, now, 40)
  const A = centers.slice(0, 15), B = centers.slice(15)
  const all = aggregate(stats(centers, visits, now, 28), S)
  const a = aggregate(stats(A, visits, now, 28), S), b = aggregate(stats(B, visits, now, 28), S)
  assert.equal(all.done, a.done + b.done)
  assert.equal(all.visitsInPeriod, a.visitsInPeriod + b.visitsInPeriod)
  assert.equal(all.visitsInRange, a.visitsInRange + b.visitsInRange)
})

test('le résultat ne dépend pas de l\'ordre des visites', () => {
  const now = NOWS[0]
  const { centers, visits } = dataset(11, now)
  const shuffled = [...visits].sort(() => rng(5)() - 0.5).reverse()
  const A = stats(centers, visits, now, 28), B = stats(centers, shuffled, now, 28)
  A.forEach((s, i) => {
    assert.equal(s.status, B[i].status)
    assert.equal(s.avg, B[i].avg)
    assert.equal(s.lastScore, B[i].lastScore)
    assert.equal(s.visitsNow, B[i].visitsNow)
  })
})

test('enregistrer une visite maintenant retire le centre de « à visiter » et incrémente les compteurs', () => {
  const now = NOWS[0]
  const { centers, visits } = dataset(13, now)
  const before = stats(centers, visits, now, 28)
  const target = before.find((s) => !s.doneNow)!
  const nv: Visit = { id: 'new', center_id: target.center.id, rs_id: 'rs', visited_by: 'rs', visited_at: now.toISOString(), answers: {}, snapshot: null, score: 70, comment: null, created_at: now.toISOString() }
  const after = stats(centers, [...visits, nv], now, 28)
  const t2 = after.find((s) => s.center.id === target.center.id)!
  assert.equal(t2.status, 'done')
  const a0 = aggregate(before, S), a1 = aggregate(after, S)
  assert.equal(a1.done, a0.done + 1)
  assert.equal(a1.todo, a0.todo - 1)
  assert.equal(a1.visitsInPeriod, a0.visitsInPeriod + 1)
  assert.ok(a1.coverage > a0.coverage)
})
