import type { ChangeEvent, Snapshot, TableName } from '../lib/types'

export interface DataAdapter {
  mode: 'local' | 'supabase'
  loadAll(): Promise<Snapshot>
  upsert(table: TableName, rows: any[]): Promise<void>
  remove(table: TableName, ids: string[]): Promise<void>
  /** Remplace tout le contenu (réinitialisation / chargement de la démo) */
  replaceAll(snapshot: Snapshot): Promise<void>
  /** Écoute les changements venant des autres utilisateurs/onglets. Renvoie la fonction de désinscription. */
  subscribe(onChange: (e: ChangeEvent) => void, onStatus?: (live: boolean) => void): () => void
}
