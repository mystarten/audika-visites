/**
 * Les six outils du serveur MCP. Toutes les règles de calcul viennent du cœur partagé (stats.ts, period.ts, indicators.ts),
 * exactement comme l'application : un seul endroit, un seul résultat. LECTURE SEULE.
 */
import type { Repo } from './repo.ts'
import { type Ctx, loose, norm, resolveName } from './context.ts'
import {
  type CenterStat, LEVEL_LABEL, STATUS_LABEL, aggregate, answerLabel, levelOf, weakPoints,
} from '../stats.ts'
import { addDays, calendarDaysBetween, isoDay } from '../period.ts'
import { fmtDate, fmtMonth } from '../format.ts'
import { latestIndicators } from '../indicators.ts'
import type { Center, Visit } from '../types.ts'

export type Result = Record<string, unknown>

export const FENETRES = ['4_semaines', '12_semaines', 'tout'] as const
export type Fenetre = (typeof FENETRES)[number]
const JOURS: Record<Fenetre, number> = { '4_semaines': 28, '12_semaines': 84, tout: 0 }
const STATUTS = { a_visiter: 'todo', fait: 'done', en_retard: 'late' } as const
export type StatutFiltre = keyof typeof STATUTS

const sur5 = (pct: number | null | undefined) => (pct == null ? null : Math.round((pct / 20) * 10) / 10)
const niveau = (pct: number | null | undefined, ctx: Ctx) => {
  const l = levelOf(pct, ctx.settings)
  return l ? LEVEL_LABEL[l] : null
}

function reference(ctx: Ctx): Result {
  return {
    date_reference: fmtDate(ctx.now),
    periode_de_visite_en_cours: {
      debut: fmtDate(ctx.period.start),
      fin: fmtDate(addDays(ctx.period.end, -1)),
      jours: ctx.settings.cycle_days,
      regle: 'Un centre est « Fait » s\'il a au moins une visite dans cette période, « À visiter » sinon, « En retard » s\'il n\'a pas été visité depuis plus de deux périodes.',
    },
  }
}

function ligne(ctx: Ctx, st: CenterStat): Result {
  return {
    code: st.center.code ?? st.center.name,
    secteur: ctx.sectorOf(st.center),
    region: ctx.regionOf(st.center)?.name ?? null,
    responsable_secteur: ctx.rsOf(st.center)?.name ?? null,
    statut: STATUS_LABEL[st.status],
    derniere_visite: st.last ? fmtDate(st.last.visited_at) : null,
    jours_depuis_derniere_visite: st.daysSince,
    dernier_score_sur_5: sur5(st.lastScore),
    niveau_dernier_score: niveau(st.lastScore, ctx),
    score_moyen_sur_5: sur5(st.avg),
    nb_visites_dans_la_fenetre: st.rangeVisits.length,
  }
}

type Sel = { ok: true; centers: Center[] } | { ok: false; erreur: string; choix: string[] }

/** Centres d'une région et/ou d'un secteur (noms approximatifs acceptés). */
function selectCenters(ctx: Ctx, region?: string, secteur?: string): Sel {
  let centers = ctx.centers
  let regionName: string | undefined
  if (region) {
    const r = resolveName(region, ctx.regions.map((x) => x.name), 'Région')
    if (!r.ok) return r
    regionName = r.values
    centers = centers.filter((c) => ctx.regionOf(c)?.name === regionName)
  }
  if (secteur) {
    const names = [...new Set(centers.map((c) => ctx.sectorOf(c)).filter(Boolean))]
    const s = resolveName(secteur, names, regionName ? `Secteur de la région ${regionName}` : 'Secteur')
    if (!s.ok) return s
    centers = centers.filter((c) => ctx.sectorOf(c) === s.values)
  }
  return { ok: true, centers }
}

const cap = (n: number | undefined, def = 20, max = 100) => Math.max(1, Math.min(max, Math.floor(n ?? def)))

// ---------------------------------------------------------------------------------------------------------------------
export function chercherCentres(ctx: Ctx, a: { nom?: string; region?: string; secteur?: string; statut?: StatutFiltre; limite?: number }): Result {
  const sel = selectCenters(ctx, a.region, a.secteur)
  if (!sel.ok) return sel
  const ids = new Set(sel.centers.map((c) => c.id))
  const q = a.nom ? loose(a.nom) : ''
  let list = ctx.stats(28).filter((s) => ids.has(s.center.id))
  if (q) list = list.filter((s) => loose(s.center.code).includes(q) || loose(s.center.name).includes(q))
  if (a.statut) list = list.filter((s) => s.status === STATUTS[a.statut!])
  list = [...list].sort((x, y) => (x.center.code ?? '').localeCompare(y.center.code ?? '', 'fr', { numeric: true }))
  const limite = cap(a.limite)
  return {
    ...reference(ctx),
    filtres: { nom: a.nom ?? null, region: a.region ?? null, secteur: a.secteur ?? null, statut: a.statut ?? null },
    fenetre_des_scores_moyens: '4 dernières semaines (jours glissants)',
    total: list.length,
    affiches: Math.min(limite, list.length),
    resultats: list.slice(0, limite).map((s) => ligne(ctx, s)),
  }
}

// ---------------------------------------------------------------------------------------------------------------------
export async function ficheCentre(ctx: Ctx, repo: Repo, a: { code: string; nb_visites?: number }): Promise<Result> {
  const q = loose(a.code)
  const center = ctx.centers.find((c) => loose(c.code) === q || loose(c.name) === q)
  if (!center)
    return {
      erreur: `Centre « ${a.code} » introuvable.`,
      choix: ctx.centers.filter((c) => loose(c.code).includes(q)).slice(0, 8).map((c) => c.code ?? c.name),
    }
  const st = ctx.statByCenterId(28).get(center.id)!
  const stAll = ctx.statByCenterId(0).get(center.id)!
  const nb = cap(a.nb_visites, 8, 30)
  const [visits, indRows, cutoff] = await Promise.all([repo.centerVisits(center.id, nb), repo.indicators(center.code ?? ''), ctx.indicatorCutoff()])
  const ind = latestIndicators(indRows, ctx.settings.indicator_labels, ctx.settings.indicator_month_rule, { i1: cutoff, i2: cutoff, i3: cutoff })
  const actions = ctx.actions.filter((x) => x.center_id === center.id)
  const jour = isoDay(ctx.now)
  const nom = (id: string | null) => (id ? (ctx.peopleById.get(id)?.name ?? null) : null)
  const rs = ctx.rsOf(center)
  const rr = rs?.manager_id ? ctx.peopleById.get(rs.manager_id) : undefined
  return {
    ...reference(ctx),
    centre: {
      code: center.code ?? center.name,
      secteur: ctx.sectorOf(center),
      region: ctx.regionOf(center)?.name ?? null,
      responsable_secteur: rs?.name ?? null,
      responsable_region: rr?.name ?? null,
    },
    statut_periode_en_cours: STATUS_LABEL[st.status],
    visites_dans_la_periode_en_cours: st.visitsNow,
    derniere_visite: st.last ? fmtDate(st.last.visited_at) : null,
    dernier_score_sur_5: sur5(st.lastScore),
    niveau_dernier_score: niveau(st.lastScore, ctx),
    score_moyen_4_semaines_sur_5: sur5(st.avg),
    score_moyen_4_semaines_precedentes_sur_5: sur5(st.prevAvg),
    evolution_points_sur_5: st.trend == null ? null : Math.round((st.trend / 20) * 10) / 10,
    score_moyen_toutes_visites_sur_5: sur5(stAll.avg),
    nombre_total_de_visites: stAll.count,
    historique_des_visites: visits.map((v: Visit) => ({
      date: fmtDate(v.visited_at),
      visite_par: nom(v.visited_by ?? v.rs_id),
      score_sur_5: sur5(v.score),
      niveau: niveau(v.score, ctx),
      reponses: Object.fromEntries(ctx.questions.map((qq) => [qq.label, answerLabel(qq, v.answers?.[qq.id])])),
      points_faibles: weakPoints(v, ctx.questions).map((x) => x.label),
      commentaire: v.comment ?? null,
    })),
    indicateurs: {
      regle: ctx.settings.indicator_month_rule === 'last_complete' ? 'dernier mois complet pour les 3 indicateurs' : 'mois le plus récent du centre',
      valeurs: ind.items.map((i) => ({
        nom: i.label,
        valeur: i.value,
        mois: i.month ? fmtMonth(i.month) : null,
        derniere_valeur_connue: i.fallback ? { valeur: i.fallback.value, mois: fmtMonth(i.fallback.month) } : null,
      })),
    },
    signalements_et_actions: actions.map((x) => ({
      statut: x.status === 'done' ? 'Terminé' : x.status === 'in_progress' ? 'En cours' : 'À traiter',
      signale_par: nom(x.created_by),
      assigne_a: nom(x.assigned_to),
      message: x.message,
      echeance: x.due_date ? fmtDate(x.due_date + 'T12:00:00Z') : null,
      en_retard: x.status !== 'done' && !!x.due_date && x.due_date < jour,
      reponse_du_rs: x.rs_response,
    })),
  }
}

// ---------------------------------------------------------------------------------------------------------------------
export function centresAVisiter(ctx: Ctx, a: { region?: string; secteur?: string; anciennete_min_jours?: number; limite?: number }): Result {
  const sel = selectCenters(ctx, a.region, a.secteur)
  if (!sel.ok) return sel
  const ids = new Set(sel.centers.map((c) => c.id))
  const all = ctx.stats(28).filter((s) => ids.has(s.center.id))
  const todo = all.filter((s) => !s.doneNow)
  const min = a.anciennete_min_jours ?? 0
  const list = todo
    .filter((s) => s.daysSince == null || s.daysSince >= min)
    // jamais visités d'abord, puis du plus ancien au plus récent
    .sort((x, y) => (y.daysSince ?? 1e9) - (x.daysSince ?? 1e9) || (x.center.code ?? '').localeCompare(y.center.code ?? '', 'fr', { numeric: true }))
  const limite = cap(a.limite)
  return {
    ...reference(ctx),
    filtres: { region: a.region ?? null, secteur: a.secteur ?? null, anciennete_min_jours: min },
    centres_dans_le_perimetre: all.length,
    deja_visites_cette_periode: all.length - todo.length,
    a_visiter_ou_en_retard: todo.length,
    dont_en_retard: todo.filter((s) => s.status === 'late').length,
    correspondant_aux_filtres: list.length,
    affiches: Math.min(limite, list.length),
    resultats: list.slice(0, limite).map((s) => ligne(ctx, s)),
  }
}

// ---------------------------------------------------------------------------------------------------------------------
export async function centresEnDifficulte(
  ctx: Ctx,
  repo: Repo,
  a: { seuil_score_sur_5?: number; periode?: Fenetre; base?: 'moyenne_periode' | 'dernier_score'; region?: string; secteur?: string; limite?: number },
): Promise<Result> {
  const sel = selectCenters(ctx, a.region, a.secteur)
  if (!sel.ok) return sel
  const periode = a.periode ?? '4_semaines'
  const base = a.base ?? 'moyenne_periode'
  const seuilSur5 = a.seuil_score_sur_5 ?? ctx.settings.warn_pct / 20
  const seuilPct = seuilSur5 * 20
  const ids = new Set(sel.centers.map((c) => c.id))
  const list = ctx.stats(JOURS[periode]).filter((s) => ids.has(s.center.id))
  const valeur = (s: CenterStat) => (base === 'dernier_score' ? (s.rangeVisits[0]?.score ?? null) : s.avg)
  const sans = list.filter((s) => valeur(s) == null).length
  const bas = list.filter((s) => valeur(s) != null && valeur(s)! < seuilPct).sort((x, y) => valeur(x)! - valeur(y)!)
  const limite = cap(a.limite)
  const top = bas.slice(0, limite)
  const lastIds = top.map((s) => s.rangeVisits[0]?.id).filter(Boolean) as string[]
  const answers = lastIds.length ? await repo.answers(lastIds) : {}
  return {
    ...reference(ctx),
    criteres: {
      seuil_score_sur_5: seuilSur5,
      periode,
      base: base === 'dernier_score' ? 'score de la dernière visite de la période' : 'score moyen des visites de la période',
    },
    centres_dans_le_perimetre: list.length,
    sans_visite_sur_la_periode: sans,
    en_difficulte: bas.length,
    affiches: top.length,
    resultats: top.map((s) => {
      const lastV = s.rangeVisits[0]
      const weak = lastV ? weakPoints({ ...lastV, answers: answers[lastV.id] ?? {} }, ctx.questions).map((x) => x.label) : []
      return {
        ...ligne(ctx, s),
        valeur_testee_sur_5: sur5(valeur(s)),
        points_faibles_derniere_visite: weak,
      }
    }),
  }
}

// ---------------------------------------------------------------------------------------------------------------------
export function actionsEnCours(ctx: Ctx, a: { responsable?: string; en_retard_seulement?: boolean; limite?: number }): Result {
  const jour = isoDay(ctx.now)
  const q = a.responsable ? norm(a.responsable) : ''
  const centerById = new Map(ctx.centers.map((c) => [c.id, c]))
  const scoreOf = (centerId: string, visitId: string | null) =>
    visitId ? (ctx.visitsByCenter.get(centerId)?.find((v) => v.id === visitId)?.score ?? null) : null
  const nom = (id: string | null) => (id ? (ctx.peopleById.get(id)?.name ?? null) : null)
  let open = ctx.actions.filter((x) => x.status !== 'done')
  if (q) open = open.filter((x) => norm(nom(x.assigned_to)).includes(q) || norm(nom(x.created_by)).includes(q))
  const rows = open.map((x) => {
    const c = centerById.get(x.center_id)
    const retard = !!x.due_date && x.due_date < jour
    return {
      x,
      retard,
      joursRetard: retard ? calendarDaysBetween(x.due_date + 'T12:00:00Z', ctx.now) : 0,
      out: {
        centre: c?.code ?? c?.name ?? null,
        secteur: c ? ctx.sectorOf(c) : null,
        region: c ? (ctx.regionOf(c)?.name ?? null) : null,
        statut: x.status === 'in_progress' ? 'En cours' : 'À traiter',
        signale_par: nom(x.created_by),
        assigne_a: nom(x.assigned_to),
        message: x.message,
        signale_le: fmtDate(x.created_at),
        echeance: x.due_date ? fmtDate(x.due_date + 'T12:00:00Z') : null,
        en_retard: retard,
        jours_de_retard: retard ? calendarDaysBetween(x.due_date + 'T12:00:00Z', ctx.now) : 0,
        reponse_du_rs: x.rs_response,
        score_de_la_visite_sur_5: sur5(scoreOf(x.center_id, x.visit_id)),
      },
    }
  })
  const enRetard = rows.filter((r) => r.retard)
  let list = a.en_retard_seulement ? enRetard : rows
  list = [...list].sort((p, r) => r.joursRetard - p.joursRetard || (p.x.due_date ?? '9999').localeCompare(r.x.due_date ?? '9999'))
  const limite = cap(a.limite)
  const res: Result = {
    ...reference(ctx),
    filtres: { responsable: a.responsable ?? null, en_retard_seulement: !!a.en_retard_seulement },
    actions_non_terminees: rows.length,
    dont_en_retard: enRetard.length,
    correspondant_aux_filtres: list.length,
    affiches: Math.min(limite, list.length),
    resultats: list.slice(0, limite).map((r) => r.out),
  }
  if (q && open.length === 0)
    res.note = `Aucune action non terminée ne concerne « ${a.responsable} » (comme signalant ou comme responsable assigné).`
  return res
}

// ---------------------------------------------------------------------------------------------------------------------
export function syntheseRegion(ctx: Ctx, a: { region: string; periode?: Fenetre }): Result {
  const r = resolveName(a.region, ctx.regions.map((x) => x.name), 'Région')
  if (!r.ok) return r
  const periode = a.periode ?? '4_semaines'
  const range = JOURS[periode]
  const rrName = ctx.people.find((p) => p.role === 'RR' && ctx.regionsById.get(p.region_id ?? '')?.name === r.values)?.name ?? null
  const centers = ctx.centers.filter((c) => ctx.regionOf(c)?.name === r.values)
  const ids = new Set(centers.map((c) => c.id))
  const stats = ctx.stats(range).filter((s) => ids.has(s.center.id))
  const agg = aggregate(stats, ctx.settings)
  const jour = isoDay(ctx.now)
  const actions = ctx.actions.filter((x) => ids.has(x.center_id) && x.status !== 'done')
  const sectors = [...new Set(centers.map((c) => ctx.sectorOf(c)))].sort((x, y) => x.localeCompare(y, 'fr', { numeric: true }))
  return {
    ...reference(ctx),
    region: r.values,
    responsable_region: rrName,
    fenetre_du_score_moyen: periode,
    centres_total: agg.centers,
    centres_visites_cette_periode: agg.done,
    couverture_pourcentage: Math.round(agg.coverage * 10) / 10,
    visites_cette_periode: agg.visitsInPeriod,
    centres_a_visiter_ou_en_retard: agg.todo,
    dont_en_retard: agg.late,
    score_moyen_sur_5: sur5(agg.avg),
    score_moyen_fenetre_precedente_sur_5: sur5(agg.prevAvg),
    evolution_points_sur_5: agg.delta == null ? null : Math.round((agg.delta / 20) * 10) / 10,
    nb_visites_dans_la_fenetre: agg.visitsInRange,
    centres_sous_le_seuil_dernier_score: agg.low,
    seuil_critique_sur_5: ctx.settings.warn_pct / 20,
    actions_ouvertes: actions.length,
    actions_en_retard: actions.filter((x) => !!x.due_date && x.due_date < jour).length,
    secteurs: sectors.map((sec) => {
      const sc = stats.filter((s) => ctx.sectorOf(s.center) === sec)
      const ag = aggregate(sc, ctx.settings)
      const scIds = new Set(sc.map((s) => s.center.id))
      const rs = ctx.rsOf(sc[0].center)
      return {
        secteur: sec,
        responsable_secteur: rs?.name ?? null,
        centres: ag.centers,
        centres_visites_cette_periode: ag.done,
        couverture_pourcentage: Math.round(ag.coverage * 10) / 10,
        visites_cette_periode: ag.visitsInPeriod,
        score_moyen_sur_5: sur5(ag.avg),
        centres_sous_le_seuil_dernier_score: ag.low,
        actions_ouvertes: actions.filter((x) => scIds.has(x.center_id)).length,
      }
    }),
  }
}
