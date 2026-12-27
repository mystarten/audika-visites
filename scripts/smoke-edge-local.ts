/**
 * Lance le VRAI point d'entrée de l'Edge Function (supabase/functions/mcp/index.ts) sous Deno, branché sur un faux serveur REST
 * local alimenté par la base de démonstration, puis lui applique scripts/smoke-mcp.ts.
 * Usage : node scripts/smoke-edge-local.ts [chemin-du-binaire-deno]
 */
import { spawn } from 'node:child_process'
import net from 'node:net'
import { generateDemo, syntheticSource } from '../supabase/functions/_shared/demo.ts'
import { servePostgrest } from '../tests/fake-postgrest.ts'
import { smoke } from './smoke-mcp.ts'

const deno = process.argv[2] ?? 'deno'
const now = new Date()
const snap = generateDemo(now, syntheticSource(now))
const rest = await servePostgrest({ regions: snap.regions, people: snap.people, centers: snap.centers, questions: snap.questions, visits: snap.visits, actions: snap.actions, settings: snap.settings, indicators: snap.indicators })
const port: number = await new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => r(p)) }) })
const child = spawn(deno, ['run', '-A', '--no-lock', '--config', 'supabase/functions/mcp/deno.json', 'supabase/functions/mcp/index.ts'], {
  env: { ...process.env, SUPABASE_URL: rest.url, SUPABASE_ANON_KEY: 'cle-anon-de-test', DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}` },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let err = ''
child.stderr.on('data', (d) => (err += d))
child.stdout.on('data', (d) => (err += d))
const url = `http://127.0.0.1:${port}/functions/v1/mcp`
try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(url, { method: 'OPTIONS' })).status === 204) break } catch { /* pas encore prêt */ }
    if (i > 240) throw new Error('Deno n\'a pas démarré :\n' + err.slice(-2000))
    await new Promise((r) => setTimeout(r, 500))
  }
  const lines = await smoke(url)
  for (const l of lines) console.log(`OK  ${l.outil.padEnd(22)} ${String(l.ms).padStart(5)} ms  ${l.resume}`)
  const writes = rest.requests.filter((r) => !r.startsWith('GET '))
  console.log(`\n${lines.length} vérifications réussies sous Deno ; ${rest.requests.length} requêtes REST, dont ${writes.length} qui n'étaient pas des lectures.`)
  if (writes.length) process.exitCode = 1
} catch (e) {
  console.error('ÉCHEC :', e)
  console.error(err.slice(-1500))
  process.exitCode = 1
} finally {
  child.kill()
  await rest.close()
}
