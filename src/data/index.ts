import type { DataAdapter } from './adapter'
import { LocalAdapter } from './local'
import { SupabaseAdapter } from './supabase'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Supabase si les 2 variables sont renseignées, sinon mode local (navigateur). */
export const adapter: DataAdapter = url && key ? new SupabaseAdapter(url, key) : new LocalAdapter()
