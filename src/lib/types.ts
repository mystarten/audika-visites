export type TableName = 'regions' | 'people' | 'centers' | 'questions' | 'visits' | 'actions' | 'settings' | 'indicators'

export const TABLES: TableName[] = ['regions', 'people', 'centers', 'questions', 'visits', 'actions', 'settings', 'indicators']

/** Clé primaire de chaque table (settings utilise "key"). */
export const PK: Record<TableName, string> = {
  regions: 'id',
  people: 'id',
  centers: 'id',
  questions: 'id',
  visits: 'id',
  actions: 'id',
  settings: 'key',
  indicators: 'id',
}

export interface Region {
  id: string
  name: string
}

export interface Person {
  id: string
  name: string
  email: string | null
  /** 'ADMIN' | 'RR' | 'RS' ... voir lib/roles.ts pour ajouter un rôle */
  role: string
  region_id: string | null
  manager_id: string | null
  sector_name: string | null
  /** Réservé pour la future connexion (Supabase Auth) */
  auth_user_id?: string | null
  created_at: string
}

export interface Center {
  id: string
  /** Code centre (ex. C0595) : clé de rapprochement avec les fichiers Excel / indicateurs */
  code: string | null
  name: string
  city: string
  department: string
  address: string | null
  rs_id: string | null
  active: boolean
  created_at: string
}

/** scale5 = note 1-5 ; scale10 = note 1-10 ; boolean = oui/non ; choice = choix dans une liste (options) */
export type QuestionType = 'scale5' | 'scale10' | 'boolean' | 'choice'

export interface ChoiceOption {
  /** identifiant stable, c'est lui qui est enregistré dans la réponse */
  key: string
  label: string
  /** contribution au score, 0 à 100 */
  score: number
}

export interface Question {
  id: string
  label: string
  help: string | null
  type: QuestionType
  options: ChoiceOption[] | null
  weight: number
  position: number
  active: boolean
}

export type AnswerValue = number | string

/** Photo de la situation au moment de la visite (pour analyser plus tard réponses vs performance). */
export interface VisitSnapshot {
  center_code: string | null
  sector: string | null
  region: string | null
  indicators: { month: string | null; i1: number | null; i2: number | null; i3: number | null; months?: { i1: string | null; i2: string | null; i3: string | null } } | null
}

export interface Visit {
  id: string
  center_id: string
  /** RS du centre au moment de la visite */
  rs_id: string
  /** Personne qui a rempli la visite (RS ou RR) */
  visited_by: string | null
  visited_at: string
  /** { [question_id]: 1..5 | 1..10 | 0/1 | clé d'option } */
  answers: Record<string, AnswerValue>
  snapshot: VisitSnapshot | null
  /** Score 0-100 figé à l'enregistrement */
  score: number
  comment: string | null
  created_at: string
}

export type ActionStatus = 'open' | 'in_progress' | 'done'

export interface ActionItem {
  id: string
  visit_id: string | null
  center_id: string
  created_by: string
  assigned_to: string
  message: string
  status: ActionStatus
  due_date: string | null
  rs_response: string | null
  created_at: string
  updated_at: string
  resolved_at: string | null
}

/** Indicateurs mensuels par centre (import Excel). id = "<code>|<YYYY-MM>" */
export interface Indicator {
  id: string
  center_code: string
  /** premier jour du mois, YYYY-MM-01 */
  month: string
  i1: number | null
  i2: number | null
  i3: number | null
}

export interface Setting {
  key: string
  value: unknown
}

export interface Snapshot {
  regions: Region[]
  people: Person[]
  centers: Center[]
  questions: Question[]
  visits: Visit[]
  actions: ActionItem[]
  settings: Setting[]
  indicators: Indicator[]
}

export type ChangeEvent =
  | { type: 'upsert'; table: TableName; rows: any[] }
  | { type: 'delete'; table: TableName; ids: string[] }
  | { type: 'reset' }

export const emptySnapshot = (): Snapshot => ({
  regions: [],
  people: [],
  centers: [],
  questions: [],
  visits: [],
  actions: [],
  settings: [],
  indicators: [],
})
