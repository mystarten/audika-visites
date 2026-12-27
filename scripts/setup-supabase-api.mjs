#!/usr/bin/env node
/**
 * Met en place un projet Supabase via l'API de gestion (alternative à la CLI, sans Docker ni installation) :
 *   1. applique les migrations de supabase/migrations (idempotentes) ;
 *   2. charge supabase/seed.sql (base FICTIVE générée par `npm run seed:sql`) UNIQUEMENT si la base est vide ;
 *   3. déploie l'Edge Function « mcp » (sans vérification de JWT : démo publique).
 *
 * Usage : SUPABASE_ACCESS_TOKEN=sbp_... node scripts/setup-supabase-api.mjs <REF-DU-PROJET> [--no-seed] [--no-function]
 * Le jeton se crée sur https://supabase.com/dashboard/account/tokens (à révoquer ensuite). Ne jamais le committer.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const [ref, ...flags] = process.argv.slice(2)
const token = process.env.SUPABASE_ACCESS_TOKEN
if (!ref || ref.startsWith('--') || !token) {
  console.error('Usage : SUPABASE_ACCESS_TOKEN=sbp_... node scripts/setup-supabase-api.mjs <REF-DU-PROJET> [--no-seed] [--no-function]')
  process.exit(1)
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase')
const api = `https://api.supabase.com/v1/projects/${ref}`
const auth = { Authorization: `Bearer ${token}` }

async function sql(query) {
  const r = await fetch(`${api}/database/query`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) })
  if (!r.ok) throw new Error(`SQL : HTTP ${r.status} ${(await r.text()).slice(0, 400)}`)
  return r.json()
}

// 1. migrations
const migDir = join(root, 'migrations')
for (const f of readdirSync(migDir).filter((x) => x.endsWith('.sql')).sort()) {
  await sql(readFileSync(join(migDir, f), 'utf8'))
  console.log(`OK  migration appliquée : ${f}`)
}

// 2. données de démonstration (seulement si la base est vide)
if (!flags.includes('--no-seed')) {
  const seed = join(root, 'seed.sql')
  if (!existsSync(seed)) console.log('--  supabase/seed.sql absent : lancer `npm run seed:sql` pour charger la base fictive')
  else {
    const [{ n }] = await sql('select count(*)::int as n from public.centers')
    if (n > 0) console.log(`--  base déjà remplie (${n} centres) : données de démo NON rechargées (le fichier est régénéré avec de nouveaux identifiants, il créerait des doublons)`)
    else {
      const stmts = readFileSync(seed, 'utf8').match(/insert into public\.\w+ [\s\S]*?on conflict do nothing;/g) ?? []
      for (const [i, s] of stmts.entries()) await sql(s)
      console.log(`OK  base de démonstration chargée (${stmts.length} lots)`)
    }
  }
}

// 3. Edge Function mcp
if (!flags.includes('--no-function')) {
  const files = []
  const walk = (d) => {
    for (const e of readdirSync(d)) {
      const p = join(d, e)
      if (statSync(p).isDirectory()) walk(p)
      else if (/\.(ts|json)$/.test(e)) files.push(p)
    }
  }
  const fnRoot = join(root, 'functions')
  walk(join(fnRoot, 'mcp'))
  walk(join(fnRoot, '_shared'))
  const form = new FormData()
  form.append('metadata', JSON.stringify({ entrypoint_path: 'mcp/index.ts', import_map_path: 'mcp/deno.json', name: 'mcp', verify_jwt: false }))
  for (const f of files) form.append('file', new Blob([readFileSync(f)]), relative(fnRoot, f))
  const r = await fetch(`${api}/functions/deploy?slug=mcp`, { method: 'POST', headers: auth, body: form })
  if (!r.ok) throw new Error(`Déploiement : HTTP ${r.status} ${(await r.text()).slice(0, 400)}`)
  const d = await r.json()
  console.log(`OK  fonction « ${d.slug} » déployée : version ${d.version}, statut ${d.status}, verify_jwt=${d.verify_jwt}`)
  console.log(`    URL : https://${ref}.supabase.co/functions/v1/mcp`)
}
