import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { fakeDb } from './helpers.ts'

/** Faux serveur REST PostgREST (lecture seule) pour tester le vrai client supabase-js : filtres eq/in/gte, order, limit/offset, Range. */
export async function servePostgrest(tables: Record<string, any[]>, opts: { maxRows?: number } = {}) {
  const { client } = fakeDb(tables, opts)
  const requests: string[] = []
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url ?? '/', 'http://x')
    requests.push(`${req.method} ${u.pathname}${u.search}`)
    const m = u.pathname.match(/^\/rest\/v1\/(\w+)$/)
    if (!m || req.method !== 'GET') {
      res.writeHead(m ? 405 : 404, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ message: m ? 'lecture seule' : 'not found' }))
    }
    let q: any = client.from(m[1]).select(u.searchParams.get('select') ?? '*')
    let limit: number | null = null
    let offset = 0
    for (const [k, v] of u.searchParams) {
      if (k === 'select') continue
      if (k === 'limit') { limit = Number(v); continue }
      if (k === 'offset') { offset = Number(v); continue }
      if (k === 'order') {
        for (const part of v.split(',')) { const [col, dir] = part.split('.'); q = q.order(col, { ascending: dir !== 'desc' }) }
        continue
      }
      const dot = v.indexOf('.')
      const op = v.slice(0, dot), val = v.slice(dot + 1)
      if (op === 'eq') q = q.eq(k, val)
      else if (op === 'gte') q = q.gte(k, val)
      else if (op === 'in') q = q.in(k, val.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, '')))
    }
    const range = req.headers.range as string | undefined
    if (range && /^\d+-\d+$/.test(range)) { const [a, b] = range.split('-').map(Number); q = q.range(a, b) }
    else if (limit != null && offset) q = q.range(offset, offset + limit - 1)
    else if (limit != null) q = q.limit(limit)
    const { data, error } = await q
    res.writeHead(error ? 500 : 200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(error ? { message: error.message } : data))
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, requests, close: () => new Promise<void>((r) => server.close(() => r())) }
}
