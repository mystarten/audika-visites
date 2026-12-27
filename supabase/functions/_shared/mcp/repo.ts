/**
 * Accès aux données du serveur MCP : STRICTEMENT EN LECTURE SEULE.
 * Seules des requêtes `select` sont émises (le type `ReadOnlyClient` n'expose rien d'autre) ; un test vérifie qu'aucune
 * écriture n'est possible. Les clés utilisées sont la clé publique "anon" : les règles RLS de la base s'appliquent, si bien
 * qu'un durcissement futur des droits ferme aussi le MCP (échec fermé) au lieu de le laisser ouvert.
 */
import type { ActionItem, AnswerValue, Center, Indicator, Person, Question, Region, Setting, Visit } from '../types.ts'

export interface QueryResult<T> {
  data: T[] | null
  error: { message: string } | null
}

/** Sous-ensemble en lecture du client supabase-js réellement utilisé. */
export interface ReadQuery<T = any> extends PromiseLike<QueryResult<T>> {
  order(column: string, opts?: { ascending?: boolean }): ReadQuery<T>
  range(from: number, to: number): ReadQuery<T>
  limit(n: number): ReadQuery<T>
  eq(column: string, value: string | number | boolean): ReadQuery<T>
  in(column: string, values: (string | number)[]): ReadQuery<T>
  gte(column: string, value: string | number): ReadQuery<T>
}
export interface ReadOnlyClient {
  from(table: string): { select(columns: string): ReadQuery }
}

export interface CoreData {
  settings: Setting[]
  regions: Region[]
  people: Person[]
  centers: Center[]
  questions: Question[]
}

export interface Repo {
  core(): Promise<CoreData>
  /** Toutes les visites, sans le détail des réponses (answers = {}). */
  visits(): Promise<Visit[]>
  actions(): Promise<ActionItem[]>
  /** Visites complètes (avec réponses) d'un centre, plus récentes d'abord. */
  centerVisits(centerId: string, limit: number): Promise<Visit[]>
  /** Indicateurs mensuels d'un centre, plus récents d'abord. */
  indicators(code: string): Promise<Indicator[]>
  /** Indicateurs des mois les plus récents, tous centres (sert à déterminer le dernier mois exploitable). */
  recentIndicators(): Promise<Indicator[]>
  answers(visitIds: string[]): Promise<Record<string, Record<string, AnswerValue>>>
}

const PAGE = 1000

/**
 * Lit toute une table par pages. On avance du nombre de lignes RÉELLEMENT reçues et on s'arrête sur une page vide :
 * si le réglage « Max rows » de l'API est inférieur à PAGE, rien n'est tronqué silencieusement.
 */
async function fetchAll<T>(q: (from: number, to: number) => PromiseLike<QueryResult<T>>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; ) {
    const { data, error } = await q(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    if (!data || data.length === 0) break
    out.push(...data)
    from += data.length
  }
  return out
}

/** Cache très court (par instance de la fonction) : évite de relire toute la base à chaque appel d'outil. */
function memo<T>(ttlMs: number) {
  const cache: Record<string, { at: number; p: Promise<T> }> = {}
  return (key: string, fn: () => Promise<T>): Promise<T> => {
    const hit = cache[key]
    if (ttlMs > 0 && hit && Date.now() - hit.at < ttlMs) return hit.p
    const p = fn()
    cache[key] = { at: Date.now(), p }
    // une lecture en échec n'est jamais conservée
    p.catch(() => {
      if (cache[key]?.p === p) delete cache[key]
    })
    return p
  }
}

export function createSupabaseRepo(db: ReadOnlyClient, opts: { ttlMs?: number } = {}): Repo {
  const cached = memo<any>(opts.ttlMs ?? 30_000)
  const table = <T>(name: string, columns: string, orderBy = 'id') =>
    fetchAll<T>((from, to) => db.from(name).select(columns).order(orderBy).range(from, to))

  return {
    core: () =>
      cached('core', async () => {
        const [settings, regions, people, centers, questions] = await Promise.all([
          table<Setting>('settings', 'key,value', 'key'),
          table<Region>('regions', 'id,name'),
          table<Person>('people', 'id,name,email,role,region_id,manager_id,sector_name,created_at'),
          table<Center>('centers', 'id,code,name,city,department,address,rs_id,active,created_at'),
          table<Question>('questions', 'id,label,help,type,options,weight,position,active'),
        ])
        return { settings, regions, people, centers, questions } satisfies CoreData
      }),

    visits: () =>
      cached('visits', async () => {
        const rows = await table<Visit>('visits', 'id,center_id,rs_id,visited_by,visited_at,score,comment,created_at')
        return rows.map((v) => ({ ...v, score: Number(v.score), answers: {}, snapshot: null }))
      }),

    actions: () => cached('actions', () => table<ActionItem>('actions', '*')),

    centerVisits: async (centerId, limit) => {
      const { data, error } = await db
        .from('visits')
        .select('*')
        .eq('center_id', centerId)
        .order('visited_at', { ascending: false })
        .limit(limit)
      if (error) throw new Error(error.message)
      return (data ?? []).map((v: Visit) => ({ ...v, score: Number(v.score) }))
    },

    indicators: async (code) => {
      const { data, error } = await db
        .from('indicators')
        .select('id,center_code,month,i1,i2,i3')
        .eq('center_code', code)
        .order('month', { ascending: false })
        .limit(36)
      if (error) throw new Error(error.message)
      return (data ?? []) as Indicator[]
    },

    recentIndicators: () =>
      cached('recentIndicators', async () => {
        const { data: top, error } = await db.from('indicators').select('month').order('month', { ascending: false }).limit(1)
        if (error) throw new Error(error.message)
        const latest = top?.[0]?.month as string | undefined
        if (!latest) return []
        const d = new Date(latest + 'T00:00:00Z')
        d.setUTCMonth(d.getUTCMonth() - 2)
        const from = d.toISOString().slice(0, 10)
        return fetchAll<Indicator>((a, b) =>
          db.from('indicators').select('id,center_code,month,i1,i2,i3').gte('month', from).order('id').range(a, b),
        )
      }),

    answers: async (ids) => {
      const out: Record<string, Record<string, AnswerValue>> = {}
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await db.from('visits').select('id,answers').in('id', ids.slice(i, i + 100))
        if (error) throw new Error(error.message)
        for (const r of data ?? []) out[r.id] = r.answers ?? {}
      }
      return out
    },
  }
}
