import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react'
import { adapter } from './index'
import { generateSeed } from './seed'
import {
  ActionItem, Center, ChangeEvent, Indicator, PK, Person, Question, Region, Snapshot, TableName, Visit, emptySnapshot,
} from '../lib/types'
import { CenterStat, Settings, buildCenterStat, buildSettings } from '../lib/stats'
import { IndicatorsLatest, latestCompleteMonth, latestIndicators } from '../lib/indicators'
import { roleOf } from '../lib/roles'
import { uid } from '../lib/format'

/** Applique un lot d'évènements (idempotent) sur un snapshot. */
function applyBatch(s: Snapshot, evs: ChangeEvent[]): Snapshot {
  const touched = new Map<TableName, Map<string, any>>()
  const getMap = (t: TableName) => {
    let m = touched.get(t)
    if (!m) {
      m = new Map((s[t] as any[]).map((r) => [r[PK[t]], r]))
      touched.set(t, m)
    }
    return m
  }
  for (const e of evs) {
    if (e.type === 'upsert') {
      const m = getMap(e.table)
      for (const r of e.rows) m.set(r[PK[e.table]], r)
    } else if (e.type === 'delete') {
      const m = getMap(e.table)
      for (const id of e.ids) m.delete(id)
    }
  }
  if (!touched.size) return s
  const next: any = { ...s }
  for (const [t, m] of touched) next[t] = [...m.values()]
  return next as Snapshot
}

export type Range = 28 | 84 | 0
export const RANGE_LABEL: Record<number, string> = { 28: '4 semaines', 84: '12 semaines', 0: 'Tout' }

export interface Toast {
  id: number
  msg: string
  kind: 'ok' | 'err'
}

interface Ctx {
  loading: boolean
  error: string | null
  mode: 'local' | 'supabase'
  live: boolean
  now: Date
  data: Snapshot
  settings: Settings
  me: Person | null
  setMeId: (id: string) => void
  range: Range
  setRange: (r: Range) => void
  // index
  peopleById: Map<string, Person>
  regionsById: Map<string, Region>
  centersById: Map<string, Center>
  questions: Question[] // actives, triées
  allQuestions: Question[]
  visitsByCenter: Map<string, Visit[]>
  indicatorsByCode: Map<string, Indicator[]>
  /** dernier mois d'indicateurs présent dans la base (tous centres confondus) */
  latestMonth: string | null
  indicatorsFor: (center: Center | undefined) => IndicatorsLatest
  statsByCenter: Map<string, CenterStat>
  // périmètre du "me"
  scopeCenters: Center[]
  scopeVisits: Visit[]
  scopeActions: ActionItem[]
  openActionsFor: (centerId: string) => ActionItem[]
  // mutations
  saveVisit: (v: Visit) => Promise<void>
  saveCenter: (c: Center) => Promise<void>
  savePerson: (p: Person) => Promise<void>
  saveRegion: (r: Region) => Promise<void>
  saveQuestion: (q: Question) => Promise<void>
  deleteQuestion: (id: string) => Promise<void>
  saveSetting: (key: string, value: unknown) => Promise<void>
  saveAction: (a: ActionItem) => Promise<void>
  resetDemo: () => Promise<void>
  bulkUpsert: (table: TableName, rows: any[]) => Promise<void>
  replaceAllData: (snap: Snapshot) => Promise<void>
  // toasts
  toasts: Toast[]
  toast: (msg: string, kind?: 'ok' | 'err') => void
}

const DataCtx = createContext<Ctx | null>(null)
export const useData = () => {
  const c = useContext(DataCtx)
  if (!c) throw new Error('DataProvider manquant')
  return c
}

const lsGet = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const lsSet = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* ignore */
  }
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Snapshot>(emptySnapshot())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [live, setLive] = useState(false)
  const [now, setNow] = useState(new Date())
  const [meId, setMeIdState] = useState<string | null>(lsGet('audika.persona'))
  const [range, setRangeState] = useState<Range>((Number(lsGet('audika.range') ?? 28) as Range) ?? 28)
  const [toasts, setToasts] = useState<Toast[]>([])
  const queue = useRef<ChangeEvent[]>([])
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(t)
  }, [])

  const toast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, msg, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'err' ? 6000 : 3000)
  }, [])

  const reload = useCallback(async () => {
    try {
      let snap = await adapter.loadAll()
      // Premier lancement en mode local : on charge la démo automatiquement.
      if (adapter.mode === 'local' && snap.people.length === 0) {
        snap = generateSeed(new Date())
        await adapter.replaceAll(snap)
      }
      setData(snap)
      setError(null)
    } catch (e: any) {
      setError(e?.message ?? String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  const flush = useCallback(() => {
    timer.current = undefined
    const evs = queue.current
    queue.current = []
    if (evs.some((e) => e.type === 'reset')) {
      reload()
      return
    }
    setData((s) => applyBatch(s, evs))
  }, [reload])

  useEffect(() => {
    reload()
    const off = adapter.subscribe(
      (e) => {
        queue.current.push(e)
        if (timer.current === undefined) timer.current = window.setTimeout(flush, 150)
      },
      (l) => setLive(l),
    )
    return off
  }, [reload, flush])

  // ---------- mutations (optimistes, puis envoi à la base)
  const mutate = useCallback(
    async (table: TableName, rows: any[]) => {
      setData((s) => applyBatch(s, [{ type: 'upsert', table, rows }]))
      try {
        await adapter.upsert(table, rows)
      } catch (e: any) {
        toast(`Échec de l'enregistrement : ${e?.message ?? e}`, 'err')
        reload()
        throw e
      }
    },
    [reload, toast],
  )

  const derived = useMemo(() => {
    const settings = buildSettings(data.settings)
    const peopleById = new Map(data.people.map((p) => [p.id, p]))
    const regionsById = new Map(data.regions.map((r) => [r.id, r]))
    const centersById = new Map(data.centers.map((c) => [c.id, c]))
    const allQuestions = [...data.questions].sort((a, b) => a.position - b.position)
    const questions = allQuestions.filter((q) => q.active)

    const visitsByCenter = new Map<string, Visit[]>()
    for (const v of data.visits) {
      const l = visitsByCenter.get(v.center_id)
      if (l) l.push(v)
      else visitsByCenter.set(v.center_id, [v])
    }
    for (const l of visitsByCenter.values()) l.sort((a, b) => b.visited_at.localeCompare(a.visited_at))

    const indicatorsByCode = new Map<string, Indicator[]>()
    let latestMonth: string | null = null
    for (const i of data.indicators) {
      const l = indicatorsByCode.get(i.center_code)
      if (l) l.push(i)
      else indicatorsByCode.set(i.center_code, [i])
      if (!latestMonth || i.month > latestMonth) latestMonth = i.month
    }
    for (const l of indicatorsByCode.values()) l.sort((a, b) => b.month.localeCompare(a.month))
    const g = latestCompleteMonth(data.indicators)
    const cutoff = { i1: g, i2: g, i3: g }
    const indicatorsFor = (c: Center | undefined) =>
      latestIndicators(c?.code ? indicatorsByCode.get(c.code) : undefined, settings.indicator_labels, settings.indicator_month_rule, cutoff)

    const statsByCenter = new Map<string, CenterStat>()
    for (const c of data.centers) {
      statsByCenter.set(c.id, buildCenterStat(c, visitsByCenter.get(c.id) ?? [], settings, now, range))
    }

    // me : persona choisie, sinon premier RR, sinon premier utilisateur
    const me =
      (meId && peopleById.get(meId)) ||
      data.people.find((p) => p.role === 'RR') ||
      data.people[0] ||
      null

    // périmètre selon le rôle
    let scopeCenters: Center[] = data.centers
    if (me) {
      const scope = roleOf(me).scope
      if (scope === 'self') scopeCenters = data.centers.filter((c) => c.rs_id === me.id)
      else if (scope === 'region')
        scopeCenters = data.centers.filter((c) => c.rs_id && peopleById.get(c.rs_id)?.region_id === me.region_id)
    }
    const scopeIds = new Set(scopeCenters.map((c) => c.id))
    const scopeVisits = data.visits.filter((v) => scopeIds.has(v.center_id))
    const scopeActions = data.actions.filter(
      (a) => scopeIds.has(a.center_id) || a.assigned_to === me?.id || a.created_by === me?.id,
    )
    const openActionsFor = (centerId: string) =>
      data.actions.filter((a) => a.center_id === centerId && a.status !== 'done')

    return {
      settings,
      me,
      peopleById,
      regionsById,
      centersById,
      questions,
      allQuestions,
      visitsByCenter,
      indicatorsByCode,
      latestMonth,
      indicatorsFor,
      statsByCenter,
      scopeCenters,
      scopeVisits,
      scopeActions,
      openActionsFor,
    }
  }, [data, now, range, meId])

  const value = useMemo<Ctx>(
    () => ({
      ...derived,
      loading,
      error,
      mode: adapter.mode,
      live,
      now,
      data,
      setMeId: (id: string) => {
        lsSet('audika.persona', id)
        setMeIdState(id)
      },
      range,
      setRange: (r: Range) => {
        lsSet('audika.range', String(r))
        setRangeState(r)
      },
      saveVisit: (v) => mutate('visits', [v]),
      saveCenter: (c) => mutate('centers', [c]),
      savePerson: (p) => mutate('people', [p]),
      saveRegion: (r) => mutate('regions', [r]),
      saveQuestion: (q) => mutate('questions', [q]),
      deleteQuestion: async (id) => {
        setData((s) => applyBatch(s, [{ type: 'delete', table: 'questions', ids: [id] }]))
        try {
          await adapter.remove('questions', [id])
        } catch (e: any) {
          toast(`Suppression impossible : ${e?.message ?? e}`, 'err')
          reload()
        }
      },
      saveSetting: (key, val) => mutate('settings', [{ key, value: val }]),
      saveAction: (a) => mutate('actions', [a]),
      bulkUpsert: (table, rows) => mutate(table, rows),
      replaceAllData: async (snap) => {
        await adapter.replaceAll(snap)
        setData(snap)
      },
      resetDemo: async () => {
        setLoading(true)
        try {
          const snap = generateSeed(new Date())
          await adapter.replaceAll(snap)
          setData(snap)
          toast('Données de démo rechargées')
        } catch (e: any) {
          toast(`Échec : ${e?.message ?? e}`, 'err')
        } finally {
          setLoading(false)
        }
      },
      toasts,
      toast,
    }),
    [derived, data, loading, error, live, now, range, toasts, mutate, reload, toast],
  )

  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>
}

export { uid }
