import type { DataAdapter } from './adapter'
import { ChangeEvent, PK, Snapshot, TABLES, TableName, emptySnapshot } from '../lib/types'

const PREFIX = 'audika.v3.'

function read(table: TableName): any[] {
  try {
    const raw = localStorage.getItem(PREFIX + table)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function write(table: TableName, rows: any[]) {
  localStorage.setItem(PREFIX + table, JSON.stringify(rows))
}

/**
 * Mode local : tout est stocké dans le navigateur (localStorage).
 * Les onglets d'un même navigateur se synchronisent en direct (BroadcastChannel).
 * Les données NE sont PAS partagées entre utilisateurs : pour ça, utiliser Supabase.
 */
export class LocalAdapter implements DataAdapter {
  mode = 'local' as const
  private bc: BroadcastChannel | null = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('audika-visites') : null

  async loadAll(): Promise<Snapshot> {
    const s: any = emptySnapshot()
    for (const t of TABLES) s[t] = read(t)
    return s as Snapshot
  }

  async upsert(table: TableName, rows: any[]) {
    const pk = PK[table]
    const map = new Map(read(table).map((r) => [r[pk], r]))
    for (const r of rows) map.set(r[pk], r)
    write(table, [...map.values()])
    this.bc?.postMessage({ type: 'upsert', table, rows } as ChangeEvent)
  }

  async remove(table: TableName, ids: string[]) {
    const set = new Set(ids)
    write(
      table,
      read(table).filter((r) => !set.has(r[PK[table]])),
    )
    this.bc?.postMessage({ type: 'delete', table, ids } as ChangeEvent)
  }

  async replaceAll(snapshot: Snapshot) {
    for (const t of TABLES) write(t, snapshot[t])
    this.bc?.postMessage({ type: 'reset' } as ChangeEvent)
  }

  subscribe(onChange: (e: ChangeEvent) => void, onStatus?: (live: boolean) => void) {
    onStatus?.(false)
    if (!this.bc) return () => {}
    const bc = new BroadcastChannel('audika-visites')
    bc.onmessage = (m) => onChange(m.data as ChangeEvent)
    return () => bc.close()
  }
}
