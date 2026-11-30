import type { DataAdapter } from './adapter'
import { ChangeEvent, PK, Snapshot, TABLES, TableName, emptySnapshot } from '../lib/types'

const DB_NAME = 'audika-visites'
const STORE = 'tables'

/** Anciennes versions : données en localStorage (limite ~5 Mo, insuffisante sur iPhone). On les supprime. */
function cleanLegacy() {
  try {
    for (const k of Object.keys(localStorage)) if (/^audika\.v\d+\./.test(k)) localStorage.removeItem(k)
  } catch {
    /* ignore */
  }
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

/**
 * Mode local : tout est stocké dans le navigateur (IndexedDB, plusieurs centaines de Mo, écritures atomiques).
 * Si IndexedDB est indisponible (navigation privée stricte), repli en mémoire : l'app fonctionne mais rien n'est conservé.
 * Les onglets d'un même navigateur se synchronisent en direct (BroadcastChannel).
 * Les données NE sont PAS partagées entre utilisateurs : pour ça, utiliser Supabase.
 */
export class LocalAdapter implements DataAdapter {
  mode = 'local' as const
  private bc: BroadcastChannel | null = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('audika-visites') : null
  private dbp: Promise<IDBDatabase | null>
  private mem = new Map<TableName, any[]>()
  private chain: Promise<unknown> = Promise.resolve()

  constructor() {
    cleanLegacy()
    this.dbp = openDb()
  }

  /** Sérialise les opérations pour éviter que deux enregistrements rapprochés s'écrasent. */
  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn)
    this.chain = run.catch(() => undefined)
    return run
  }

  private async readAll(): Promise<Record<TableName, any[]>> {
    const db = await this.dbp
    const out = {} as Record<TableName, any[]>
    if (!db) {
      for (const t of TABLES) out[t] = this.mem.get(t) ?? []
      return out
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const st = tx.objectStore(STORE)
      for (const t of TABLES) {
        const rq = st.get(t)
        rq.onsuccess = () => (out[t] = (rq.result as any[] | undefined) ?? [])
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Lecture IndexedDB impossible'))
      tx.onabort = () => reject(tx.error ?? new Error('Lecture IndexedDB annulée'))
    })
    return out
  }

  /** Écrit plusieurs tables dans UNE transaction : tout ou rien. */
  private async writeTables(entries: [TableName, any[]][]) {
    const db = await this.dbp
    if (!db) {
      for (const [t, rows] of entries) this.mem.set(t, rows)
      return
    }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      const st = tx.objectStore(STORE)
      for (const [t, rows] of entries) st.put(rows, t)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error ?? new Error('Écriture IndexedDB impossible'))
      tx.onabort = () => reject(tx.error ?? new Error('Écriture IndexedDB annulée (espace insuffisant ?)'))
    })
  }

  async loadAll(): Promise<Snapshot> {
    return this.enqueue(async () => {
      const all = await this.readAll()
      const s: any = emptySnapshot()
      for (const t of TABLES) s[t] = all[t]
      return s as Snapshot
    })
  }

  async upsert(table: TableName, rows: any[]) {
    await this.enqueue(async () => {
      const pk = PK[table]
      const all = await this.readAll()
      const map = new Map((all[table] as any[]).map((r) => [r[pk], r]))
      for (const r of rows) map.set(r[pk], r)
      await this.writeTables([[table, [...map.values()]]])
    })
    this.bc?.postMessage({ type: 'upsert', table, rows } as ChangeEvent)
  }

  async remove(table: TableName, ids: string[]) {
    await this.enqueue(async () => {
      const set = new Set(ids)
      const all = await this.readAll()
      await this.writeTables([[table, (all[table] as any[]).filter((r) => !set.has(r[PK[table]]))]])
    })
    this.bc?.postMessage({ type: 'delete', table, ids } as ChangeEvent)
  }

  async replaceAll(snapshot: Snapshot) {
    await this.enqueue(() => this.writeTables(TABLES.map((t) => [t, snapshot[t]] as [TableName, any[]])))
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
