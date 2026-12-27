import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { generateDemo, syntheticSource } from '../supabase/functions/_shared/demo.ts'
import { createSupabaseRepo } from '../supabase/functions/_shared/mcp/repo.ts'
import { createApp } from '../supabase/functions/_shared/mcp/server.ts'
import type { Snapshot } from '../supabase/functions/_shared/types.ts'
import { fakeDb, serve } from './helpers.ts'

// mercredi 30/12/2026 12:00 à Paris. Semaine de visite en cours : lundi 28/12 00:00 -> lundi 04/01 00:00 (heure de Paris)
const NOW = new Date('2026-12-30T11:00:00Z')
const P_START = '2026-12-27T23:00:00.000Z'
const P_END = '2027-01-03T23:00:00.000Z'
const TODAY = '2026-12-30'

const snap: Snapshot = generateDemo(NOW, syntheticSource(NOW))
const tables = (s: Snapshot) => ({ regions: s.regions, people: s.people, centers: s.centers, questions: s.questions, visits: s.visits, actions: s.actions, settings: s.settings, indicators: s.indicators })

// ---- calculs de référence, écrits sans réutiliser le code testé (dates en constantes, comptages bruts)
const peopleById = new Map(snap.people.map((p) => [p.id, p]))
const regionOf = (cid: string) => peopleById.get(snap.centers.find((c) => c.id === cid)!.rs_id!)!.region_id
const regionName = (id: string | null) => snap.regions.find((r) => r.id === id)!.name
const sectorOfCenter = (cid: string) => peopleById.get(snap.centers.find((c) => c.id === cid)!.rs_id!)!.sector_name!
const inPeriod = (iso: string) => iso >= P_START && iso < P_END
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null)
const r1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10)
const sur5 = (pct: number | null) => (pct == null ? null : Math.round((pct / 20) * 10) / 10)
const inWin = (iso: string, days: number) => new Date(iso).getTime() >= NOW.getTime() - days * 86400000 && new Date(iso).getTime() <= NOW.getTime()
const regionCenters = (name: string) => snap.centers.filter((c) => regionName(regionOf(c.id)) === name)

let srv: Awaited<ReturnType<typeof serve>>
let client: Client
let log: string[]

async function call(name: string, args: Record<string, unknown> = {}) {
  const res: any = await client.callTool({ name, arguments: args })
  const text = res.content?.[0]?.text as string
  return { isError: !!res.isError, text, data: res.isError && !text.trim().startsWith('{') ? null : JSON.parse(text) }
}

before(async () => {
  const db = fakeDb(tables(snap))
  log = db.log
  srv = await serve(createApp(createSupabaseRepo(db.client, { ttlMs: 0 }), { now: () => NOW }))
  client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(srv.url)))
})
after(async () => {
  await client.close()
  await srv.close()
})

test('le jeu de test contient bien des visites dans la période en cours et des centres à visiter', () => {
  assert.ok(snap.visits.some((v) => inPeriod(v.visited_at)))
  assert.ok(new Set(snap.visits.filter((v) => inPeriod(v.visited_at)).map((v) => v.center_id)).size < snap.centers.length)
})

test('catalogue : 6 outils, tous en lecture seule, décrits en français', async () => {
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map((t) => t.name).sort(), ['actions_en_cours', 'centres_a_visiter', 'centres_en_difficulte', 'chercher_centres', 'fiche_centre', 'synthese_region'])
  for (const t of tools) {
    assert.equal(t.annotations?.readOnlyHint, true, `${t.name} readOnlyHint`)
    assert.equal(t.annotations?.destructiveHint, false, `${t.name} destructiveHint`)
    assert.match(t.description ?? '', /Lecture seule/, `${t.name} description`)
    assert.match(t.description ?? '', /centre|région|action/i)
    assert.ok(t.inputSchema && (t.inputSchema as any).type === 'object', `${t.name} schéma`)
  }
})

test('synthese_region : mêmes chiffres qu\'un comptage indépendant, et visites >= centres visités', async () => {
  for (const reg of snap.regions) {
    const { data, isError } = await call('synthese_region', { region: reg.name })
    assert.equal(isError, false)
    const centers = regionCenters(reg.name)
    const ids = new Set(centers.map((c) => c.id))
    const vp = snap.visits.filter((v) => ids.has(v.center_id) && inPeriod(v.visited_at))
    const done = new Set(vp.map((v) => v.center_id))
    assert.equal(data.centres_total, centers.length)
    assert.equal(data.centres_visites_cette_periode, done.size)
    assert.equal(data.visites_cette_periode, vp.length)
    assert.ok(data.visites_cette_periode >= data.centres_visites_cette_periode)
    assert.equal(data.centres_a_visiter_ou_en_retard, centers.length - done.size)
    assert.equal(data.couverture_pourcentage, Math.round((done.size / centers.length) * 1000) / 10)
    const win = snap.visits.filter((v) => ids.has(v.center_id) && inWin(v.visited_at, 28))
    assert.equal(data.score_moyen_sur_5, sur5(mean(win.map((v) => v.score))))
    assert.equal(data.nb_visites_dans_la_fenetre, win.length)
    const low = centers.filter((c) => {
      const last = snap.visits.filter((v) => v.center_id === c.id).sort((a, b) => b.visited_at.localeCompare(a.visited_at))[0]
      return last && last.score < 60
    }).length
    assert.equal(data.centres_sous_le_seuil_dernier_score, low)
    // la somme des secteurs retombe sur la région
    const sum = (k: string) => data.secteurs.reduce((n: number, s: any) => n + s[k], 0)
    assert.equal(sum('centres'), data.centres_total)
    assert.equal(sum('centres_visites_cette_periode'), data.centres_visites_cette_periode)
    assert.equal(sum('visites_cette_periode'), data.visites_cette_periode)
    const open = snap.actions.filter((a) => ids.has(a.center_id) && a.status !== 'done')
    assert.equal(data.actions_ouvertes, open.length)
    assert.equal(data.actions_en_retard, open.filter((a) => a.due_date && a.due_date < TODAY).length)
  }
})

test('noms approximatifs de région, et erreur claire avec la liste des choix', async () => {
  const ok = await call('synthese_region', { region: 'nord est' })
  assert.equal(ok.data.region, 'NORD-EST')
  const ko = await call('synthese_region', { region: 'Bretagne' })
  assert.equal(ko.isError, true)
  assert.match(ko.data.erreur, /introuvable/)
  assert.ok(ko.data.choix.includes('SUD-OUEST'))
})

test('centres_a_visiter : un centre visité cette semaine n\'y est jamais ; classement par ancienneté', async () => {
  const done = new Set(snap.visits.filter((v) => inPeriod(v.visited_at)).map((v) => v.center_id))
  // à l'échelle de la région : comptages
  const reg = await call('centres_a_visiter', { region: 'SUD-EST', limite: 100 })
  const centers = regionCenters('SUD-EST')
  assert.equal(reg.data.centres_dans_le_perimetre, centers.length)
  assert.equal(reg.data.a_visiter_ou_en_retard, centers.filter((c) => !done.has(c.id)).length)
  assert.equal(reg.data.deja_visites_cette_periode, centers.filter((c) => done.has(c.id)).length)
  for (const r of reg.data.resultats) assert.notEqual(r.statut, 'Fait')
  // à l'échelle d'un secteur : liste complète (moins de 100 lignes)
  const sec = await call('centres_a_visiter', { secteur: 'SE-2', limite: 100 })
  const inSector = snap.centers.filter((c) => sectorOfCenter(c.id) === 'SE-2')
  const codes = new Set(sec.data.resultats.map((r: any) => r.code))
  assert.equal(sec.data.resultats.length, sec.data.correspondant_aux_filtres)
  for (const c of inSector) assert.equal(codes.has(c.code), !done.has(c.id), `${c.code}`)
  const jours = sec.data.resultats.map((r: any) => r.jours_depuis_derniere_visite ?? 1e9)
  assert.deepEqual(jours, [...jours].sort((a: number, b: number) => b - a))
  const old = await call('centres_a_visiter', { secteur: 'SE-2', anciennete_min_jours: 14, limite: 100 })
  for (const r of old.data.resultats) assert.ok(r.jours_depuis_derniere_visite == null || r.jours_depuis_derniere_visite >= 14)
})

test('chercher_centres : par texte, secteur et statut, cohérent avec centres_a_visiter', async () => {
  const one = await call('chercher_centres', { nom: 'c10001' })
  assert.equal(one.data.resultats[0].code, 'C10001')
  assert.equal(one.data.resultats[0].secteur, 'NE-1')
  const todo = await call('chercher_centres', { secteur: 'NE-1', statut: 'a_visiter', limite: 100 })
  const late = await call('chercher_centres', { secteur: 'NE-1', statut: 'en_retard', limite: 100 })
  const fait = await call('chercher_centres', { secteur: 'NE-1', statut: 'fait', limite: 100 })
  const all = await call('chercher_centres', { secteur: 'NE-1', limite: 100 })
  assert.equal(todo.data.total + late.data.total + fait.data.total, all.data.total)
  const dash = await call('centres_a_visiter', { secteur: 'NE-1', limite: 100 })
  assert.equal(dash.data.a_visiter_ou_en_retard, todo.data.total + late.data.total)
  assert.equal(dash.data.dont_en_retard, late.data.total)
  // « fait » ⟺ au moins une visite dans la période
  const doneCodes = new Set(snap.centers.filter((c) => snap.visits.some((v) => v.center_id === c.id && inPeriod(v.visited_at))).map((c) => c.code))
  for (const r of fait.data.resultats) assert.ok(doneCodes.has(r.code))
  for (const r of [...todo.data.resultats, ...late.data.resultats]) assert.ok(!doneCodes.has(r.code))
})

test('fiche_centre : historique, réponses lisibles, indicateurs du dernier mois complet, actions', async () => {
  const { data } = await call('fiche_centre', { code: 'c10001', nb_visites: 5 })
  assert.equal(data.centre.code, 'C10001')
  const mine = snap.visits.filter((v) => v.center_id === snap.centers.find((c) => c.code === 'C10001')!.id).sort((a, b) => b.visited_at.localeCompare(a.visited_at))
  assert.equal(data.nombre_total_de_visites, mine.length)
  assert.equal(data.historique_des_visites.length, Math.min(5, mine.length))
  assert.equal(data.historique_des_visites[0].score_sur_5, sur5(mine[0].score))
  assert.equal(data.dernier_score_sur_5, sur5(mine[0].score))
  assert.equal(data.score_moyen_toutes_visites_sur_5, sur5(mean(mine.map((v) => v.score))))
  assert.deepEqual(Object.keys(data.historique_des_visites[0].reponses), snap.questions.map((q) => q.label))
  assert.ok(Object.values(data.historique_des_visites[0].reponses).every((x) => x !== '-'))
  // décembre est incomplet dans le jeu de test (indicateur 1 à 0, indicateur 3 vide) : on attend novembre
  assert.equal(data.indicateurs.valeurs.length, 3)
  for (const v of data.indicateurs.valeurs.filter((x: any) => x.valeur != null)) assert.equal(v.mois, 'novembre 2026')
  const miss = await call('fiche_centre', { code: 'C1000' })
  assert.equal(miss.isError, true)
  assert.ok(miss.data.choix.length > 0)
})

test('centres_en_difficulte : seuil, période, bases de calcul ; points faibles de la dernière visite', async () => {
  const def = await call('centres_en_difficulte', { limite: 100 })
  assert.equal(def.data.criteres.seuil_score_sur_5, 3)
  const expected = snap.centers.filter((c) => {
    const w = snap.visits.filter((v) => v.center_id === c.id && inWin(v.visited_at, 28)).map((v) => v.score)
    return w.length && mean(w)! < 60
  })
  assert.equal(def.data.en_difficulte, expected.length)
  const vals = def.data.resultats.map((r: any) => r.valeur_testee_sur_5)
  assert.deepEqual(vals, [...vals].sort((a: number, b: number) => a - b))
  for (const r of def.data.resultats) assert.ok(r.valeur_testee_sur_5 < 3.05) // arrondi à 1 décimale
  const strict = await call('centres_en_difficulte', { seuil_score_sur_5: 5, periode: 'tout', limite: 1 })
  assert.ok(strict.data.en_difficulte > def.data.en_difficulte)
  const lastBase = await call('centres_en_difficulte', { base: 'dernier_score', periode: '12_semaines', limite: 100 })
  assert.equal(lastBase.data.criteres.periode, '12_semaines')
  const withWeak = def.data.resultats.find((r: any) => r.points_faibles_derniere_visite.length)
  if (withWeak) assert.ok(snap.questions.some((q) => withWeak.points_faibles_derniere_visite.includes(q.label)))
  const nothing = await call('centres_en_difficulte', { seuil_score_sur_5: 0, limite: 5 })
  assert.equal(nothing.data.en_difficulte, 0)
  assert.deepEqual(nothing.data.resultats, [])
})

test('actions_en_cours : non terminées, retards calculés en heure de Paris, filtre par responsable', async () => {
  const { data } = await call('actions_en_cours', { limite: 100 })
  const open = snap.actions.filter((a) => a.status !== 'done')
  assert.equal(data.actions_non_terminees, open.length)
  assert.equal(data.dont_en_retard, open.filter((a) => a.due_date && a.due_date < TODAY).length)
  for (const r of data.resultats) assert.ok(r.statut === 'À traiter' || r.statut === 'En cours')
  const retard = await call('actions_en_cours', { en_retard_seulement: true, limite: 100 })
  assert.equal(retard.data.resultats.length, data.dont_en_retard)
  for (const r of retard.data.resultats) assert.ok(r.jours_de_retard > 0)
  const jr = retard.data.resultats.map((r: any) => r.jours_de_retard)
  assert.deepEqual(jr, [...jr].sort((a: number, b: number) => b - a))
  const who = peopleById.get(open[0].assigned_to)!.name
  const f = await call('actions_en_cours', { responsable: who, limite: 100 })
  assert.ok(f.data.resultats.length > 0)
  for (const r of f.data.resultats) assert.ok(r.assigne_a === who || r.signale_par === who)
})

test('LECTURE SEULE : aucune écriture dans le code du serveur, aucune clé service_role', () => {
  const files = [
    ...readdirSync('supabase/functions/_shared/mcp').map((f) => `supabase/functions/_shared/mcp/${f}`),
    'supabase/functions/mcp/index.ts',
  ]
  for (const f of files) {
    const src = readFileSync(f, 'utf8')
    for (const bad of [/\.insert\(/, /\.update\(/, /\.upsert\(/, /\.delete\(/, /\.rpc\(/, /service_role/i, /SERVICE_ROLE/])
      assert.ok(!bad.test(src), `${f} contient ${bad}`)
  }
  assert.ok(log.length > 0 && log.every((l) => /\.select\(/.test(l)), 'toutes les requêtes sont des select')
})

test('pagination : un plafond de 500 lignes par requête ne tronque rien', async () => {
  const small = fakeDb(tables(snap), { maxRows: 500 })
  const s2 = await serve(createApp(createSupabaseRepo(small.client, { ttlMs: 0 }), { now: () => NOW }))
  const c2 = new Client({ name: 't2', version: '1' })
  await c2.connect(new StreamableHTTPClientTransport(new URL(s2.url)))
  const a: any = await c2.callTool({ name: 'synthese_region', arguments: { region: 'SUD-EST' } })
  const b = await call('synthese_region', { region: 'SUD-EST' })
  assert.deepEqual(JSON.parse(a.content[0].text), b.data)
  await c2.close()
  await s2.close()
})

test('erreur de base : message générique, aucun détail interne exposé', async () => {
  const broken = fakeDb(tables(snap), { failTables: ['visits'] })
  const s3 = await serve(createApp(createSupabaseRepo(broken.client, { ttlMs: 0 }), { now: () => NOW }))
  const c3 = new Client({ name: 't3', version: '1' })
  await c3.connect(new StreamableHTTPClientTransport(new URL(s3.url)))
  const r: any = await c3.callTool({ name: 'synthese_region', arguments: { region: 'SUD-EST' } })
  assert.equal(r.isError, true)
  assert.match(r.content[0].text, /impossible de lire les données/)
  assert.ok(!/boom|secret|visits/.test(r.content[0].text))
  await c3.close()
  await s3.close()
})

test('HTTP : préflight CORS, méthodes non prises en charge sans erreur 500', async () => {
  const pre = await fetch(srv.url, { method: 'OPTIONS' })
  assert.equal(pre.status, 204)
  assert.equal(pre.headers.get('access-control-allow-origin'), '*')
  const get = await fetch(srv.url, { method: 'GET', headers: { accept: 'text/event-stream' } })
  assert.ok(get.status >= 400 && get.status < 500, `GET -> ${get.status}`)
  await get.body?.cancel()
  const noAccept = await fetch(srv.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })
  assert.ok(noAccept.status >= 400 && noAccept.status < 500, `POST sans Accept -> ${noAccept.status}`)
  await noAccept.body?.cancel()
})
