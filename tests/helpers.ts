import http from 'node:http'
import type { AddressInfo } from 'node:net'
import type { ReadOnlyClient, ReadQuery, QueryResult } from '../supabase/functions/_shared/mcp/repo.ts'

/**
 * Faux client PostgREST/supabase-js : seulement `from().select()` (lecture), avec les mêmes limites que l'API réelle
 * (plafond de lignes par requête « max rows »). Toute écriture est impossible : la méthode n'existe pas.
 */
export function fakeDb(tables: Record<string, any[]>, opts: { maxRows?: number; failTables?: string[] } = {}) {
  const maxRows = opts.maxRows ?? 1000
  const log: string[] = []
  const client: ReadOnlyClient = {
    from(table: string) {
      return {
        select(columns: string): ReadQuery {
          const cols = columns.trim() === '*' ? null : columns.split(',').map((c) => c.trim())
          const filters: ((r: any) => boolean)[] = []
          let order: { col: string; asc: boolean } | null = null
          let range: [number, number] | null = null
          let lim: number | null = null
          const q: any = {
            order: (col: string, o?: { ascending?: boolean }) => ((order = { col, asc: o?.ascending !== false }), q),
            range: (a: number, b: number) => ((range = [a, b]), q),
            limit: (n: number) => ((lim = n), q),
            eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
            in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), q),
            gte: (c: string, v: string | number) => (filters.push((r) => r[c] >= v), q),
            then: (ok: (r: QueryResult<any>) => unknown, ko: (e: unknown) => unknown) => {
              const run = (): QueryResult<any> => {
                log.push(`${table}.select(${columns})`)
                if (opts.failTables?.includes(table)) return { data: null, error: { message: `boom sur ${table} (détail interne secret)` } }
                let rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)))
                if (order) {
                  const { col, asc } = order
                  rows = [...rows].sort((a, b) => (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * (asc ? 1 : -1))
                }
                if (range) rows = rows.slice(range[0], range[1] + 1)
                if (lim != null) rows = rows.slice(0, lim)
                rows = rows.slice(0, maxRows)
                const out = rows.map((r) => {
                  const c = structuredClone(r)
                  if (!cols) return c
                  return Object.fromEntries(cols.filter((k) => k in c).map((k) => [k, c[k]]))
                })
                return { data: out, error: null }
              }
              return Promise.resolve().then(run).then(ok, ko)
            },
          }
          return q as ReadQuery
        },
      }
    },
  }
  return { client, log }
}

/** Sert un handler `fetch` (Request -> Response) sur un port local, comme le ferait Deno.serve. */
export async function serve(app: (req: Request) => Promise<Response>) {
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const c of req) chunks.push(c as Buffer)
    const headers = new Headers()
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
    const port = (server.address() as AddressInfo).port
    const request = new Request(`http://127.0.0.1:${port}${req.url}`, {
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks),
    })
    const response = await app(request)
    res.writeHead(response.status, Object.fromEntries((response.headers as any).entries()))
    if (response.body) for await (const chunk of response.body as any) res.write(chunk)
    res.end()
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const port = (server.address() as AddressInfo).port
  return { url: `http://127.0.0.1:${port}/functions/v1/mcp`, close: () => new Promise<void>((r) => server.close(() => r())) }
}
