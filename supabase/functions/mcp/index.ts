// Point d'entrée de l'Edge Function « mcp » : serveur MCP en lecture seule (démo publique, SANS authentification).
// Les données sont fictives. La seule clé utilisée est la clé publique "anon" (injectée par Supabase) ; aucune clé d'administration n'est lue ni nécessaire.
import { createClient } from '@supabase/supabase-js'
import { createSupabaseRepo, type ReadOnlyClient } from '../_shared/mcp/repo.ts'
import { createApp } from '../_shared/mcp/server.ts'

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Response | Promise<Response>): unknown }

const url = Deno.env.get('SUPABASE_URL')
const key = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY')
if (!url || !key) throw new Error('SUPABASE_URL et SUPABASE_ANON_KEY doivent être définis (injectés automatiquement par Supabase).')

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) as unknown as ReadOnlyClient
Deno.serve(createApp(createSupabaseRepo(db)))
