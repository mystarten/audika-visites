import { createClient, SupabaseClient } from '@supabase/supabase-js'
import type { DataAdapter } from './adapter'
import { ChangeEvent, PK, Snapshot, TABLES, TableName, emptySnapshot } from '../lib/types'

const PAGE = 1000
const CHUNK = 500

/** Ordre sûr pour les insertions (parents d'abord) et suppressions (enfants d'abord). */
const INSERT_ORDER: TableName[] = ['regions', 'people', 'questions', 'centers', 'indicators', 'visits', 'actions', 'settings']
/** Les indicateurs (import mensuel, milliers de lignes) ne passent pas par le temps réel. */
const NO_REALTIME: TableName[] = ['indicators']
const DELETE_ORDER: TableName[] = [...INSERT_ORDER].reverse()

export class SupabaseAdapter implements DataAdapter {
  mode = 'supabase' as const
  private sb: SupabaseClient

  constructor(url: string, anonKey: string) {
    this.sb = createClient(url, anonKey, { realtime: { params: { eventsPerSecond: 20 } } })
  }

  /** Lit toute une table par pages ; avance du nombre de lignes reçues (robuste à un plafond « Max rows » plus bas que PAGE). */
  private async fetchAll(table: TableName): Promise<any[]> {
    const out: any[] = []
    for (let from = 0; ; ) {
      const { data, error } = await this.sb
        .from(table)
        .select('*')
        .order(PK[table], { ascending: true })
        .range(from, from + PAGE - 1)
      if (error) throw new Error(`${table}: ${error.message}`)
      if (!data || data.length === 0) break
      out.push(...data)
      from += data.length
    }
    return out
  }

  async loadAll(): Promise<Snapshot> {
    const s: any = emptySnapshot()
    const results = await Promise.all(TABLES.map((t) => this.fetchAll(t)))
    TABLES.forEach((t, i) => (s[t] = results[i]))
    return s as Snapshot
  }

  async upsert(table: TableName, rows: any[]) {
    for (let i = 0; i < rows.length; i += CHUNK) {
      const { error } = await this.sb.from(table).upsert(rows.slice(i, i + CHUNK), { onConflict: PK[table] })
      if (error) throw new Error(`${table}: ${error.message}`)
    }
  }

  async remove(table: TableName, ids: string[]) {
    const { error } = await this.sb.from(table).delete().in(PK[table], ids)
    if (error) throw new Error(`${table}: ${error.message}`)
  }

  async replaceAll(snapshot: Snapshot) {
    for (const t of DELETE_ORDER) {
      const { error } = await this.sb.from(t).delete().not(PK[t], 'is', null)
      if (error) throw new Error(`${t}: ${error.message}`)
    }
    for (const t of INSERT_ORDER) {
      if (snapshot[t].length) await this.upsert(t, snapshot[t])
    }
  }

  subscribe(onChange: (e: ChangeEvent) => void, onStatus?: (live: boolean) => void) {
    const channel = this.sb
      .channel('audika-live')
      .on('postgres_changes', { event: '*', schema: 'public' }, (p: any) => {
        const table = p.table as TableName
        if (!TABLES.includes(table) || NO_REALTIME.includes(table)) return
        if (p.eventType === 'DELETE') {
          const id = p.old?.[PK[table]]
          if (id != null) onChange({ type: 'delete', table, ids: [id] })
        } else if (p.new) {
          onChange({ type: 'upsert', table, rows: [p.new] })
        }
      })
      .subscribe((status: string) => onStatus?.(status === 'SUBSCRIBED'))
    return () => {
      this.sb.removeChannel(channel)
    }
  }
}
