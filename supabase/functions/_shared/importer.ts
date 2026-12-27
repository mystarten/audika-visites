import type { Center, Indicator, Person, Region, Snapshot } from './types.ts'
import { uid } from './format.ts'

type Row = (string | number | boolean | Date | null)[]

const norm = (v: unknown) =>
  String(v ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()

const str = (v: unknown) => (v == null ? '' : String(v).trim())

/** Trouve la ligne d'en-tête contenant tous les libellés attendus (tolère lignes vides / colonnes décalées). */
function findHeader(rows: Row[], wanted: string[][]) {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const cells = rows[i].map(norm)
    const idx = wanted.map((alts) => cells.findIndex((c) => alts.includes(c)))
    if (idx.every((x) => x >= 0)) return { row: i, idx }
  }
  return null
}

export interface ParsedBase {
  centers: { code: string; region: string; sector: string }[]
  ignored: number
  duplicates: string[]
}

export function parseBase(rows: Row[]): ParsedBase | { error: string } {
  const h = findHeader(rows, [['region'], ['secteur'], ['id', 'cen_code', 'code']])
  if (!h) return { error: "En-têtes introuvables : colonnes attendues « Région », « Secteur », « ID »." }
  const out: ParsedBase['centers'] = []
  const seen = new Set<string>()
  const duplicates: string[] = []
  let ignored = 0
  for (const r of rows.slice(h.row + 1)) {
    const region = str(r[h.idx[0]])
    const sector = str(r[h.idx[1]])
    const code = str(r[h.idx[2]])
    if (!region || !sector || !code) {
      if (r.some((c) => c != null && String(c).trim() !== '')) ignored++
      continue
    }
    if (seen.has(code)) {
      duplicates.push(code)
      continue
    }
    seen.add(code)
    out.push({ code, region, sector })
  }
  return { centers: out, ignored, duplicates }
}

export interface ParsedIndicators {
  rows: { code: string; month: string; i1: number | null; i2: number | null; i3: number | null; region: string; sector: string }[]
  ignored: number
}

const MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12,
}

/** "January 2026" / "janvier 2026" / Date / "2026-01" -> "2026-01-01" */
export function parseMonth(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-01`
  }
  const s = norm(v)
  let m = s.match(/^([a-z]+)\s+(\d{4})$/)
  if (m && MONTHS[m[1]]) return `${m[2]}-${String(MONTHS[m[1]]).padStart(2, '0')}-01`
  m = s.match(/^(\d{4})-(\d{1,2})/)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-01`
  return null
}

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

export function parseIndicators(rows: Row[]): ParsedIndicators | { error: string } {
  const h = findHeader(rows, [['cen_code', 'id', 'code'], ['month year name', 'mois', 'month'], ['indicateur 1'], ['indicateur 2'], ['indicateur 3']])
  if (!h) return { error: "En-têtes introuvables : colonnes attendues « CEN_CODE », « Month Year Name », « Indicateur 1 », « Indicateur 2 », « Indicateur 3 »." }
  const reg = findHeader(rows, [['region'], ['secteur']])
  const out: ParsedIndicators['rows'] = []
  let ignored = 0
  for (const r of rows.slice(h.row + 1)) {
    const code = str(r[h.idx[0]])
    const month = parseMonth(r[h.idx[1]])
    if (!code || !month) {
      if (r.some((c) => c != null && String(c).trim() !== '')) ignored++
      continue
    }
    out.push({
      code,
      month,
      i1: num(r[h.idx[2]]),
      i2: num(r[h.idx[3]]),
      i3: num(r[h.idx[4]]),
      region: reg ? str(r[reg.idx[0]]) : '',
      sector: reg ? str(r[reg.idx[1]]) : '',
    })
  }
  return { rows: out, ignored }
}

export interface ImportReport {
  centers: number
  regions: number
  sectors: number
  bySector: { sector: string; n: number }[]
  baseIgnored: number
  baseDuplicates: string[]
  indicatorRows: number
  indicatorCenters: number
  indicatorIgnored: number
  months: string[]
  latestMonth: string | null
  /** pour le dernier mois global : part de valeurs vides par indicateur */
  latestEmpty: { i1: number; i2: number; i3: number; total: number } | null
  /** codes présents dans les indicateurs mais absents de la Base Centres (non importés) */
  orphanCodes: { code: string; sector: string }[]
  /** centres de la Base sans aucun indicateur */
  noIndicator: string[]
  /** centres dont le dernier mois est antérieur au dernier mois global */
  staleCenters: number
  negatives: number
  /** mois dont un indicateur est vide ou à 0 pour au moins 90 % des centres (mois probablement incomplet) */
  incompleteMonths: { month: string; keys: ('i1' | 'i2' | 'i3')[]; share: number }[]
}

export function buildReport(base: ParsedBase, ind: ParsedIndicators | null): ImportReport {
  const codes = new Set(base.centers.map((c) => c.code))
  const sectors = new Map<string, number>()
  for (const c of base.centers) sectors.set(c.sector, (sectors.get(c.sector) ?? 0) + 1)
  const report: ImportReport = {
    centers: base.centers.length,
    regions: new Set(base.centers.map((c) => c.region)).size,
    sectors: sectors.size,
    bySector: [...sectors].map(([sector, n]) => ({ sector, n })).sort((a, b) => a.sector.localeCompare(b.sector, 'fr')),
    baseIgnored: base.ignored,
    baseDuplicates: base.duplicates,
    indicatorRows: 0,
    indicatorCenters: 0,
    indicatorIgnored: 0,
    months: [],
    latestMonth: null,
    latestEmpty: null,
    orphanCodes: [],
    noIndicator: [],
    staleCenters: 0,
    negatives: 0,
    incompleteMonths: [],
  }
  if (!ind) return report
  report.indicatorRows = ind.rows.length
  report.indicatorIgnored = ind.ignored
  const months = [...new Set(ind.rows.map((r) => r.month))].sort()
  report.months = months
  report.latestMonth = months[months.length - 1] ?? null
  const withInd = new Set(ind.rows.map((r) => r.code))
  report.indicatorCenters = [...withInd].filter((c) => codes.has(c)).length
  const orphans = new Map<string, string>()
  for (const r of ind.rows) if (!codes.has(r.code)) orphans.set(r.code, r.sector)
  report.orphanCodes = [...orphans].map(([code, sector]) => ({ code, sector })).sort((a, b) => a.code.localeCompare(b.code))
  report.noIndicator = base.centers.filter((c) => !withInd.has(c.code)).map((c) => c.code)
  const last = report.latestMonth
  const latestRows = ind.rows.filter((r) => r.month === last)
  report.latestEmpty = {
    total: latestRows.length,
    i1: latestRows.filter((r) => r.i1 == null).length,
    i2: latestRows.filter((r) => r.i2 == null).length,
    i3: latestRows.filter((r) => r.i3 == null).length,
  }
  const lastByCode = new Map<string, string>()
  for (const r of ind.rows) if (codes.has(r.code) && (lastByCode.get(r.code) ?? '') < r.month) lastByCode.set(r.code, r.month)
  report.staleCenters = [...lastByCode.values()].filter((m) => m !== last).length
  for (const m of months) {
    const rs = ind.rows.filter((r) => r.month === m)
    const keys = (['i1', 'i2', 'i3'] as const).filter((k) => rs.filter((r) => r[k] == null || r[k] === 0).length / rs.length >= 0.9)
    if (keys.length) report.incompleteMonths.push({ month: m, keys, share: 0.9 })
  }
  report.negatives = ind.rows.filter((r) => (r.i1 ?? 0) < 0 || (r.i2 ?? 0) < 0 || (r.i3 ?? 0) < 0).length
  return report
}

/**
 * Construit les lignes à enregistrer à partir des fichiers.
 * `existing` (optionnel) permet de réutiliser les identifiants existants (rapprochement par code / région / secteur),
 * pour mettre à jour sans casser les visites déjà saisies.
 */
export function buildRows(base: ParsedBase, ind: ParsedIndicators | null, existing?: Snapshot) {
  const now = new Date().toISOString()
  const regions: Region[] = []
  const people: Person[] = []
  const centers: Center[] = []

  const regionBy = new Map<string, Region>((existing?.regions ?? []).map((r) => [r.name, r]))
  const rrBy = new Map<string, Person>((existing?.people ?? []).filter((p) => p.role === 'RR').map((p) => [p.region_id ?? '', p]))
  const rsBy = new Map<string, Person>((existing?.people ?? []).filter((p) => p.role === 'RS' && p.sector_name).map((p) => [p.sector_name as string, p]))
  const centerBy = new Map<string, Center>((existing?.centers ?? []).filter((c) => c.code).map((c) => [c.code as string, c]))

  for (const c of base.centers) {
    let region = regionBy.get(c.region)
    if (!region) {
      region = { id: uid(), name: c.region }
      regionBy.set(c.region, region)
      regions.push(region)
    }
    let rr = rrBy.get(region.id)
    if (!rr) {
      rr = { id: uid(), name: `RR ${c.region}`, email: null, role: 'RR', region_id: region.id, manager_id: null, sector_name: null, created_at: now }
      rrBy.set(region.id, rr)
      people.push(rr)
    }
    let rs = rsBy.get(c.sector)
    if (!rs) {
      rs = { id: uid(), name: `RS ${c.sector}`, email: null, role: 'RS', region_id: region.id, manager_id: rr.id, sector_name: c.sector, created_at: now }
      rsBy.set(c.sector, rs)
      people.push(rs)
    }
    const prev = centerBy.get(c.code)
    centers.push({
      id: prev?.id ?? uid(),
      code: c.code,
      name: prev?.name ?? c.code,
      city: prev?.city ?? '',
      department: prev?.department ?? '',
      address: prev?.address ?? null,
      rs_id: rs.id,
      active: true,
      created_at: prev?.created_at ?? now,
    })
  }

  const known = new Set(base.centers.map((c) => c.code))
  const indicators: Indicator[] = (ind?.rows ?? [])
    .filter((r) => known.has(r.code))
    .map((r) => ({ id: `${r.code}|${r.month.slice(0, 7)}`, center_code: r.code, month: r.month, i1: r.i1, i2: r.i2, i3: r.i3 }))

  return { regions, people, centers, indicators }
}
