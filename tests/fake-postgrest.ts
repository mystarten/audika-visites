import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { fakeDb } from './helpers.ts'

const PKS: Record<string, string> = { settings: 'key' }
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'access-control-allow-headers': '*',
  'access-control-expose-headers': 'content-range',
}

/**
 * Faux serveur REST PostgREST pour tester le vrai client supabase-js : lecture (filtres eq/in/gte, order, limit/offset, Range)
 * et, si writable, écriture (upsert POST, DELETE par in/not.is.null) qui MODIFIE les tableaux fournis en place,
 * de sorte qu'un autre lecteur de ces tableaux (le serveur MCP) voie les changements.
 */
export async function servePostgrest(tables: Record<string, any[]>, opts: { maxRows?: number; writable?: boolean } = {}) {
  const { client } = fakeDb(tables, opts)
  const requests: string[] = []
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url ?? '/', 'http://x')
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end() }
    requests.push(`${req.method} ${u.pathname}${u.search}`)
    const m = u.pathname.match(/^\/rest\/v1\/(\w+)$/)
    const json = { 'content-type': 'application/json', ...CORS }
    if (m && req.method !== 'GET' && opts.writable) {
      const table = m[1]
      const pk = PKS[table] ?? 'id'
      const arr = (tables[table] ??= [])
      if (req.method === 'POST') {
        const chunks: Buffer[] = []
        for await (const c of req) chunks.push(c as Buffer)
        const rows = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        for (const r of Array.isArray(rows) ? rows : [rows]) {
          const i = arr.findIndex((x) => x[pk] === r[pk])
          if (i >= 0) arr[i] = { ...arr[i], ...r }
          else arr.push(r)
        }
        res.writeHead(201, CORS)
        return res.end()
      }
      if (req.method === 'DELETE') {
        const f = u.searchParams.get(pk) ?? ''
        const keep = f === 'not.is.null' ? [] : f.startsWith('in.') ? arr.filter((x) => !f.slice(4, -1).split(',').map((y) => y.replace(/^"|"$/g, '')).includes(String(x[pk]))) : arr
        arr.splice(0, arr.length, ...keep)
        res.writeHead(204, CORS)
        return res.end()
      }
    }
    if (!m || req.method !== 'GET') {
      res.writeHead(m ? 405 : 404, json)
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
    res.writeHead(error ? 500 : 200, json)
    res.end(JSON.stringify(error ? { message: error.message } : data))
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, requests, close: () => new Promise<void>((r) => server.close(() => r())) }
}
