/**
 * Test de bout en bout d'un serveur MCP déjà en ligne : appelle réellement chacun des six outils avec le client MCP officiel
 * et vérifie des invariants qui ne dépendent PAS du contenu de la base (cohérence entre outils).
 * Usage : node scripts/smoke-mcp.ts https://<projet>.supabase.co/functions/v1/mcp
 */
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import assert from 'node:assert/strict'

export interface SmokeLine { outil: string; arguments: unknown; ms: number; resume: string }

export async function smoke(url: string, log: (l: SmokeLine & { sortie: unknown }) => void = () => {}): Promise<SmokeLine[]> {
  const client = new Client({ name: 'audika-smoke', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(url)))
  const lines: SmokeLine[] = []
  const call = async (outil: string, args: Record<string, unknown>, resume: (d: any) => string, expectError = false) => {
    const t0 = Date.now()
    const res: any = await client.callTool({ name: outil, arguments: args })
    const text = res.content?.[0]?.text ?? ''
    assert.equal(!!res.isError, expectError, `${outil} ${JSON.stringify(args)} -> ${text.slice(0, 200)}`)
    const data = JSON.parse(text)
    const line = { outil, arguments: args, ms: Date.now() - t0, resume: resume(data) }
    lines.push(line)
    log({ ...line, sortie: data })
    return data
  }
  try {
    const { tools } = await client.listTools()
    assert.deepEqual(tools.map((t) => t.name).sort(), ['actions_en_cours', 'centres_a_visiter', 'centres_en_difficulte', 'chercher_centres', 'fiche_centre', 'synthese_region'])
    assert.ok(tools.every((t) => t.annotations?.readOnlyHint === true), 'tous les outils sont en lecture seule')
    lines.push({ outil: 'tools/list', arguments: {}, ms: 0, resume: `${tools.length} outils, tous readOnlyHint=true` })

    // la liste des régions est obtenue par une erreur volontaire : aucune hypothèse sur le contenu de la base
    const bad = await call('synthese_region', { region: 'zzz-inexistante' }, (d) => `erreur attendue, choix : ${d.choix.join(', ')}`, true)
    const regions: string[] = bad.choix
    assert.ok(regions.length > 0)
    const reg = regions[0]

    const syn = await call('synthese_region', { region: reg }, (d) => `${d.region} : ${d.centres_visites_cette_periode}/${d.centres_total} centres visités (${d.couverture_pourcentage} %), ${d.visites_cette_periode} visites, score moyen ${d.score_moyen_sur_5}/5, ${d.actions_ouvertes} actions ouvertes`)
    assert.ok(syn.visites_cette_periode >= syn.centres_visites_cette_periode, 'visites >= centres visités')
    assert.equal(syn.centres_visites_cette_periode + syn.centres_a_visiter_ou_en_retard, syn.centres_total)
    assert.equal(Math.round((syn.centres_visites_cette_periode / syn.centres_total) * 1000) / 10, syn.couverture_pourcentage)
    for (const k of ['centres', 'centres_visites_cette_periode', 'visites_cette_periode'])
      assert.equal(syn.secteurs.reduce((n: number, s: any) => n + s[k], 0), { centres: syn.centres_total, centres_visites_cette_periode: syn.centres_visites_cette_periode, visites_cette_periode: syn.visites_cette_periode }[k])

    const aVisiter = await call('centres_a_visiter', { region: reg, limite: 5 }, (d) => `${d.a_visiter_ou_en_retard} à visiter dont ${d.dont_en_retard} en retard ; 1er : ${d.resultats[0]?.code} (${d.resultats[0]?.jours_depuis_derniere_visite ?? 'jamais'} j)`)
    assert.equal(aVisiter.a_visiter_ou_en_retard, syn.centres_a_visiter_ou_en_retard, 'centres_a_visiter = synthese_region')
    assert.equal(aVisiter.deja_visites_cette_periode, syn.centres_visites_cette_periode)
    assert.ok(aVisiter.resultats.every((r: any) => r.statut !== 'Fait'), 'aucun centre visité dans « à visiter »')

    const fait = await call('chercher_centres', { region: reg, statut: 'fait', limite: 1 }, (d) => `${d.total} centres « Fait » dans ${reg}`)
    assert.equal(fait.total, syn.centres_visites_cette_periode, 'chercher_centres(fait) = synthese_region')
    const todo = await call('chercher_centres', { region: reg, statut: 'a_visiter', limite: 1 }, (d) => `${d.total} centres « À visiter »`)
    const late = await call('chercher_centres', { region: reg, statut: 'en_retard', limite: 1 }, (d) => `${d.total} centres « En retard »`)
    assert.equal(todo.total + late.total, syn.centres_a_visiter_ou_en_retard)
    assert.equal(late.total, syn.dont_en_retard)

    const code = aVisiter.resultats[0]?.code ?? fait.resultats[0]?.code
    const fiche = await call('fiche_centre', { code, nb_visites: 3 }, (d) => `${d.centre.code} (${d.centre.secteur}, ${d.centre.responsable_secteur}) : ${d.statut_periode_en_cours}, dernier score ${d.dernier_score_sur_5}/5, ${d.nombre_total_de_visites} visites, indicateurs : ${d.indicateurs.valeurs.map((v: any) => `${v.nom}=${v.valeur} (${v.mois})`).join(' ; ')}`)
    assert.equal(fiche.centre.code, code)
    if (fiche.historique_des_visites[0]) assert.equal(fiche.historique_des_visites[0].score_sur_5, fiche.dernier_score_sur_5)
    const miss = await call('fiche_centre', { code: 'ZZZZZ' }, (d) => `erreur attendue : ${d.erreur}`, true)
    assert.ok(Array.isArray(miss.choix))

    const diff = await call('centres_en_difficulte', { region: reg, limite: 5 }, (d) => `${d.en_difficulte} centres sous ${d.criteres.seuil_score_sur_5}/5 (${d.criteres.periode}) ; plus faible : ${d.resultats[0]?.code} à ${d.resultats[0]?.valeur_testee_sur_5}/5, points faibles : ${(d.resultats[0]?.points_faibles_derniere_visite ?? []).join(', ') || '-'}`)
    const v = diff.resultats.map((r: any) => r.valeur_testee_sur_5)
    assert.deepEqual(v, [...v].sort((a: number, b: number) => a - b))
    assert.ok(diff.resultats.every((r: any) => r.valeur_testee_sur_5 <= diff.criteres.seuil_score_sur_5 + 0.05))

    const acts = await call('actions_en_cours', { limite: 5 }, (d) => `${d.actions_non_terminees} actions non terminées dont ${d.dont_en_retard} en retard`)
    const late2 = await call('actions_en_cours', { en_retard_seulement: true, limite: 100 }, (d) => `${d.resultats.length} en retard`)
    assert.equal(late2.resultats.length, acts.dont_en_retard)
  } finally {
    await client.close()
  }
  return lines
}

// exécution directe : node scripts/smoke-mcp.ts <url>
if (process.argv[1]?.endsWith('smoke-mcp.ts') && process.argv[2]) {
  const verbose = process.argv.includes('--json')
  const lines = await smoke(process.argv[2], verbose ? (l) => console.log(JSON.stringify(l)) : undefined)
  for (const l of lines) console.log(`OK  ${l.outil.padEnd(22)} ${String(l.ms).padStart(5)} ms  ${l.resume}`)
  console.log(`\n${lines.length} vérifications réussies sur ${process.argv[2]}`)
}
