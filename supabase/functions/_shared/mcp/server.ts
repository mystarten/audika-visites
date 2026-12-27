/**
 * Serveur MCP « Audika Visites » : outils en LECTURE SEULE, transport Streamable HTTP sans état
 * (chaque requête construit son propre serveur, ce qui convient aux Edge Functions).
 * SDK : @modelcontextprotocol/server v2 (guide officiel Supabase « Deploy MCP servers »).
 */
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { Repo } from './repo.ts'
import { buildCtx } from './context.ts'
import {
  FENETRES, type Result, actionsEnCours, centresAVisiter, centresEnDifficulte, chercherCentres, ficheCentre, syntheseRegion,
} from './tools.ts'

export const SERVER_NAME = 'audika-visites'
export const SERVER_VERSION = '1.0.0'

const INSTRUCTIONS = `Serveur de DÉMONSTRATION en lecture seule sur le suivi des visites de centres (Audika Visites). Toutes les données sont fictives.
Vocabulaire : un « responsable secteur » (RS) visite ses centres ; un « responsable région » (RR) pilote plusieurs secteurs. Les scores sont sur 5. La « période en cours » est la semaine de visite (lundi à dimanche, heure de Paris) : un centre est « Fait » s'il a été visité pendant cette période, « À visiter » sinon, « En retard » s'il n'a pas été visité depuis plus de deux périodes.
Les noms de région et de secteur peuvent être approximatifs (ex. « nord est », « NE-1 »). En cas d'erreur, l'outil renvoie la liste des choix possibles.
Aucun outil ne modifie les données.`

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const

const limite = z.number().int().min(1).max(100).optional().describe('Nombre maximum de lignes à afficher (défaut 20, maximum 100).')
const region = z.string().trim().min(1).max(60).optional().describe('Nom de la région (approximatif accepté), par exemple « SUD-EST ».')
const secteur = z.string().trim().min(1).max(60).optional().describe('Nom du secteur (approximatif accepté), par exemple « NE-1 ».')
const periode = z
  .enum(FENETRES)
  .optional()
  .describe('Fenêtre d\'analyse des scores : 4_semaines (défaut), 12_semaines ou tout (tout l\'historique).')

function buildServer(repo: Repo, now: () => Date): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION }, { instructions: INSTRUCTIONS })

  /** Exécute un outil : contexte frais, résultat en JSON lisible, erreurs métier signalées par isError, erreurs techniques masquées. */
  const run =
    <A>(name: string, fn: (ctx: Awaited<ReturnType<typeof buildCtx>>, args: A) => Result | Promise<Result>) =>
    async (args: A) => {
      try {
        const result = await fn(await buildCtx(repo, now()), args)
        const isError = 'erreur' in result
        return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }], ...(isError ? { isError: true } : {}) }
      } catch (e) {
        console.error(`[mcp] ${name} a échoué :`, e instanceof Error ? e.message : e)
        return {
          isError: true,
          content: [{ type: 'text' as const, text: 'Erreur : impossible de lire les données pour le moment. Réessayez dans un instant.' }],
        }
      }
    }

  server.registerTool(
    'chercher_centres',
    {
      title: 'Chercher des centres',
      description:
        'Recherche des centres par code ou nom, région, secteur et/ou statut de visite pour la période (semaine) en cours. ' +
        'Pour chaque centre : statut (À visiter, Fait, En retard), dernière visite, dernier score et score moyen sur 4 semaines. ' +
        'À utiliser pour retrouver un centre ou lister les centres d\'un secteur ou d\'une région. Lecture seule.',
      inputSchema: z.object({
        nom: z.string().trim().min(1).max(60).optional().describe('Texte à chercher dans le code ou le nom du centre, par exemple « C10001 ».'),
        region,
        secteur,
        statut: z.enum(['a_visiter', 'fait', 'en_retard']).optional().describe('Ne garder que les centres dans ce statut pour la période en cours.'),
        limite,
      }),
      annotations: { title: 'Chercher des centres', ...READ_ONLY },
    },
    run('chercher_centres', (ctx, a) => chercherCentres(ctx, a)),
  )

  server.registerTool(
    'fiche_centre',
    {
      title: 'Fiche d\'un centre',
      description:
        'Fiche complète d\'un centre à partir de son code : responsable, statut de la période en cours, scores (dernier, moyen sur 4 semaines, évolution, moyenne de toutes les visites), ' +
        'historique des dernières visites avec les réponses, les points faibles et les commentaires, indicateurs du dernier mois complet, signalements et plans d\'action. Lecture seule.',
      inputSchema: z.object({
        code: z.string().trim().min(1).max(30).describe('Code du centre, par exemple « C10001 ».'),
        nb_visites: z.number().int().min(1).max(30).optional().describe('Nombre de visites à détailler dans l\'historique (défaut 8, maximum 30).'),
      }),
      annotations: { title: 'Fiche d\'un centre', ...READ_ONLY },
    },
    run('fiche_centre', (ctx, a) => ficheCentre(ctx, repo, a)),
  )

  server.registerTool(
    'centres_a_visiter',
    {
      title: 'Centres à visiter',
      description:
        'Liste les centres qui n\'ont PAS encore été visités pendant la période (semaine) en cours, classés du plus ancien au plus récent (les centres jamais visités en premier). ' +
        'Un centre déjà visité cette semaine n\'apparaît jamais. Filtres : région, secteur, ancienneté minimale de la dernière visite en jours. Lecture seule.',
      inputSchema: z.object({
        region,
        secteur,
        anciennete_min_jours: z.number().int().min(0).max(3650).optional().describe('Ne garder que les centres dont la dernière visite date d\'au moins ce nombre de jours (les centres jamais visités sont toujours inclus).'),
        limite,
      }),
      annotations: { title: 'Centres à visiter', ...READ_ONLY },
    },
    run('centres_a_visiter', (ctx, a) => centresAVisiter(ctx, a)),
  )

  server.registerTool(
    'centres_en_difficulte',
    {
      title: 'Centres en difficulté',
      description:
        'Liste les centres dont le score est sous un seuil, du plus faible au plus élevé, avec les points faibles de leur dernière visite. ' +
        'Par défaut : score moyen des visites des 4 dernières semaines inférieur à 3,0 sur 5 (seuil critique de l\'application). ' +
        'Paramètres : seuil (sur 5), période, base de calcul (moyenne de la période ou score de la dernière visite), région, secteur. Les centres sans visite sur la période sont comptés à part. Lecture seule.',
      inputSchema: z.object({
        seuil_score_sur_5: z.number().min(0).max(5).optional().describe('Seuil sur 5 : les centres strictement en dessous sont listés (défaut 3,0).'),
        periode,
        base: z.enum(['moyenne_periode', 'dernier_score']).optional().describe('moyenne_periode (défaut) : score moyen des visites de la période ; dernier_score : score de la dernière visite de la période.'),
        region,
        secteur,
        limite,
      }),
      annotations: { title: 'Centres en difficulté', ...READ_ONLY },
    },
    run('centres_en_difficulte', (ctx, a) => centresEnDifficulte(ctx, repo, a)),
  )

  server.registerTool(
    'actions_en_cours',
    {
      title: 'Actions en cours',
      description:
        'Liste les signalements et plans d\'action non terminés (statuts « À traiter » et « En cours »), avec le centre, qui a signalé, qui doit agir, l\'échéance et le retard en jours. ' +
        'Filtres : responsable (nom du responsable secteur concerné ou du responsable région qui a signalé) et retard uniquement. Les plus en retard en premier. Lecture seule.',
      inputSchema: z.object({
        responsable: z.string().trim().min(1).max(60).optional().describe('Nom ou partie du nom d\'un responsable (secteur ou région), par exemple « RS NE-1 ».'),
        en_retard_seulement: z.boolean().optional().describe('Si vrai, ne garder que les actions dont l\'échéance est dépassée.'),
        limite,
      }),
      annotations: { title: 'Actions en cours', ...READ_ONLY },
    },
    run('actions_en_cours', (ctx, a) => actionsEnCours(ctx, a)),
  )

  server.registerTool(
    'synthese_region',
    {
      title: 'Synthèse d\'une région',
      description:
        'Tableau de bord d\'une région : centres visités cette période et couverture, nombre de visites de la période, centres à visiter ou en retard, score moyen sur 5 avec son évolution, ' +
        'centres sous le seuil critique, actions ouvertes et en retard, et le détail par secteur. Mêmes définitions que l\'application. Lecture seule.',
      inputSchema: z.object({
        region: z.string().trim().min(1).max(60).describe('Nom de la région (approximatif accepté), par exemple « NORD-EST ».'),
        periode,
      }),
      annotations: { title: 'Synthèse d\'une région', ...READ_ONLY },
    },
    run('synthese_region', (ctx, a) => syntheseRegion(ctx, a)),
  )

  return server
}

const CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, accept, authorization, mcp-session-id, mcp-protocol-version, last-event-id',
  'access-control-expose-headers': 'mcp-session-id',
  'access-control-max-age': '86400',
}

/** Handler `fetch` complet : CORS, MCP Streamable HTTP sans état, erreurs techniques masquées. */
export function createApp(repo: Repo, opts: { now?: () => Date } = {}): (req: Request) => Promise<Response> {
  const now = opts.now ?? (() => new Date())
  const handler = createMcpHandler(() => buildServer(repo, now))
  return async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    try {
      const res = await handler.fetch(req)
      const headers = new Headers(res.headers)
      for (const [k, v] of Object.entries(CORS)) headers.set(k, v)
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
    } catch (e) {
      console.error('[mcp] erreur de transport :', e instanceof Error ? e.message : e)
      return new Response(JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: 'Erreur interne du serveur.' }, id: null }), {
        status: 500,
        headers: { 'content-type': 'application/json', ...CORS },
      })
    }
  }
}
