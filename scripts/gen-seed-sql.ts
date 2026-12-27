/**
 * Génère le SQL de la base de démonstration 100 % FICTIVE (régions génériques, secteurs « NE-1 », codes « C10001 »...).
 * Usage : node scripts/gen-seed-sql.ts [fichier-de-sortie.sql] [date-ISO-de-référence]
 * (Node 22.18+ exécute le TypeScript directement.) Sans fichier de sortie, écrit sur la sortie standard.
 * Les visites sont datées par rapport à "maintenant" ; la fonction SQL refresh_demo_dates() garde ensuite les dates à jour.
 */
import { writeFileSync } from 'node:fs'
import { generateDemo, syntheticSource } from '../supabase/functions/_shared/demo.ts'

const out = process.argv[2]
const now = process.argv[3] ? new Date(process.argv[3]) : new Date()
const snap = generateDemo(now, syntheticSource(now))

const JSONB = new Set(['options', 'answers', 'snapshot', 'value'])
const COLS: Record<string, string[]> = {
  regions: ['id', 'name'],
  people: ['id', 'name', 'email', 'role', 'region_id', 'manager_id', 'sector_name', 'created_at'],
  questions: ['id', 'label', 'help', 'type', 'options', 'weight', 'position', 'active'],
  centers: ['id', 'code', 'name', 'city', 'department', 'address', 'rs_id', 'active', 'created_at'],
  indicators: ['id', 'center_code', 'month', 'i1', 'i2', 'i3'],
  visits: ['id', 'center_id', 'rs_id', 'visited_by', 'visited_at', 'answers', 'snapshot', 'score', 'comment', 'created_at'],
  actions: ['id', 'visit_id', 'center_id', 'created_by', 'assigned_to', 'message', 'status', 'due_date', 'rs_response', 'created_at', 'updated_at', 'resolved_at'],
  settings: ['key', 'value'],
}
const ORDER = ['regions', 'people', 'questions', 'centers', 'indicators', 'visits', 'actions', 'settings']

const q = (s: string) => `'${s.replace(/'/g, "''")}'`
function lit(col: string, v: unknown): string {
  if (v === null || v === undefined) return 'null'
  if (JSONB.has(col)) return `${q(JSON.stringify(v))}::jsonb`
  if (typeof v === 'number') return Number.isFinite(v) ? String(col === 'score' ? Math.round(v * 100) / 100 : v) : 'null'
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  return q(String(v))
}

const lines: string[] = ['-- Base de démonstration FICTIVE générée par scripts/gen-seed-sql.ts (ne contient aucune donnée réelle)', 'begin;']
for (const t of ORDER) {
  const rows = (snap as any)[t] as Record<string, unknown>[]
  const cols = COLS[t]
  for (let i = 0; i < rows.length; i += 400) {
    const batch = rows.slice(i, i + 400).map((r) => `(${cols.map((c) => lit(c, r[c])).join(',')})`)
    lines.push(`insert into public.${t} (${cols.join(',')}) values\n${batch.join(',\n')}\non conflict do nothing;`)
  }
}
lines.push('commit;')
const sql = lines.join('\n') + '\n'
if (out) writeFileSync(out, sql)
else process.stdout.write(sql)
const counts = Object.fromEntries(ORDER.map((t) => [t, (snap as any)[t].length]))
console.error(JSON.stringify(counts))
