import { ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './ui'
import { downloadCsv, toCsv } from '../lib/csv'

export interface Col<T> {
  id: string
  header: string
  /** Valeur brute : sert au tri, aux filtres, à la recherche et à l'export CSV */
  value: (r: T) => string | number | null | undefined
  render?: (r: T) => ReactNode
  align?: 'left' | 'right' | 'center'
  /** 'select' = liste déroulante des valeurs ; 'min' = valeur minimale */
  filter?: 'select' | 'min'
  hidden?: boolean
  sortable?: boolean
  noExport?: boolean
}

interface Props<T> {
  rows: T[]
  columns: Col<T>[]
  rowKey: (r: T) => string
  onRowClick?: (r: T) => void
  exportName?: string
  initialSort?: { id: string; dir: 'asc' | 'desc' }
  pageSize?: number
  toolbar?: ReactNode
  empty?: ReactNode
  searchPlaceholder?: string
}

const norm = (s: unknown) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

export function DataTable<T>({ rows, columns, rowKey, onRowClick, exportName = 'export', initialSort, pageSize = 25, toolbar, empty, searchPlaceholder = 'Rechercher...' }: Props<T>) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<{ id: string; dir: 'asc' | 'desc' } | null>(initialSort ?? null)
  const [filters, setFilters] = useState<Record<string, string>>({})
  const [hidden, setHidden] = useState<Set<string>>(new Set(columns.filter((c) => c.hidden).map((c) => c.id)))
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(pageSize)
  const [showFilters, setShowFilters] = useState(false)
  const [showCols, setShowCols] = useState(false)
  const colsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!showCols) return
    const h = (e: MouseEvent) => {
      if (colsRef.current && !colsRef.current.contains(e.target as Node)) setShowCols(false)
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [showCols])

  const filterCols = columns.filter((c) => c.filter)
  const activeFilters = Object.values(filters).filter((v) => v !== '' && v != null).length

  const options = useMemo(() => {
    const o: Record<string, string[]> = {}
    for (const c of filterCols) {
      if (c.filter !== 'select') continue
      const set = new Set<string>()
      for (const r of rows) {
        const v = c.value(r)
        if (v != null && v !== '') set.add(String(v))
      }
      o[c.id] = [...set].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))
    }
    return o
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, columns])

  const visibleCols = columns.filter((c) => !hidden.has(c.id))

  const processed = useMemo(() => {
    const nq = norm(q).trim()
    let out = rows
    if (nq) {
      out = out.filter((r) => columns.some((c) => norm(c.value(r)).includes(nq)))
    }
    for (const c of filterCols) {
      const f = filters[c.id]
      if (f === '' || f == null) continue
      if (c.filter === 'select') out = out.filter((r) => String(c.value(r) ?? '') === f)
      else {
        const min = Number(f.replace(',', '.'))
        if (!Number.isNaN(min)) out = out.filter((r) => Number(c.value(r) ?? -Infinity) >= min)
      }
    }
    if (sort) {
      const col = columns.find((c) => c.id === sort.id)
      if (col) {
        const dir = sort.dir === 'asc' ? 1 : -1
        out = [...out].sort((a, b) => {
          const va = col.value(a)
          const vb = col.value(b)
          if (va == null || va === '') return vb == null || vb === '' ? 0 : 1
          if (vb == null || vb === '') return -1
          if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir
          return String(va).localeCompare(String(vb), 'fr', { numeric: true, sensitivity: 'base' }) * dir
        })
      }
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, columns, q, filters, sort])

  const pages = size === 0 ? 1 : Math.max(1, Math.ceil(processed.length / size))
  const cur = Math.min(page, pages - 1)
  const shown = size === 0 ? processed : processed.slice(cur * size, cur * size + size)

  const toggleSort = (c: Col<T>) => {
    if (c.sortable === false) return
    setSort((s) => (!s || s.id !== c.id ? { id: c.id, dir: 'asc' } : s.dir === 'asc' ? { id: c.id, dir: 'desc' } : null))
  }

  const exportCsv = () => {
    const cols = visibleCols.filter((c) => !c.noExport)
    downloadCsv(`${exportName}.csv`, toCsv(cols.map((c) => c.header), processed.map((r) => cols.map((c) => c.value(r)))))
  }

  return (
    <div className="dt">
      <div className="dt-bar">
        <label className="search">
          <Icon name="search" size={16} />
          <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} placeholder={searchPlaceholder} aria-label="Recherche" />
          {q && (
            <button className="icon-btn sm" onClick={() => setQ('')} aria-label="Effacer la recherche">
              <Icon name="x" size={14} />
            </button>
          )}
        </label>
        {filterCols.length > 0 && (
          <button className={`btn btn-ghost ${showFilters || activeFilters ? 'active' : ''}`} onClick={() => setShowFilters((v) => !v)}>
            <Icon name="filter" size={16} /> Filtres{activeFilters ? <b className="count">{activeFilters}</b> : null}
          </button>
        )}
        <div className="rel" ref={colsRef}>
          <button className={`btn btn-ghost ${showCols ? 'active' : ''}`} onClick={() => setShowCols((v) => !v)}>
            <Icon name="columns" size={16} /> Colonnes
          </button>
          {showCols && (
            <div className="popup">
              {columns.map((c) => (
                <label key={c.id} className="check">
                  <input
                    type="checkbox"
                    checked={!hidden.has(c.id)}
                    onChange={() =>
                      setHidden((h) => {
                        const n = new Set(h)
                        n.has(c.id) ? n.delete(c.id) : n.add(c.id)
                        return n
                      })
                    }
                  />
                  {c.header}
                </label>
              ))}
            </div>
          )}
        </div>
        <button className="btn btn-ghost" onClick={exportCsv} title="Exporter les lignes filtrées en CSV (Excel)">
          <Icon name="download" size={16} /> Exporter (CSV, Excel)
        </button>
        {toolbar}
      </div>

      {showFilters && (
        <div className="dt-filters">
          {filterCols.map((c) => (
            <label key={c.id} className="field">
              <span>{c.header}{c.filter === 'min' ? ' (min.)' : ''}</span>
              {c.filter === 'select' ? (
                <select value={filters[c.id] ?? ''} onChange={(e) => { setFilters((f) => ({ ...f, [c.id]: e.target.value })); setPage(0) }}>
                  <option value="">Tous</option>
                  {(options[c.id] ?? []).map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              ) : (
                <input inputMode="decimal" placeholder="ex. 60" value={filters[c.id] ?? ''} onChange={(e) => { setFilters((f) => ({ ...f, [c.id]: e.target.value })); setPage(0) }} />
              )}
            </label>
          ))}
          {activeFilters > 0 && (
            <button className="btn btn-link" onClick={() => setFilters({})}>Réinitialiser</button>
          )}
        </div>
      )}

      <div className="dt-scroll">
        <table>
          <thead>
            <tr>
              {visibleCols.map((c) => {
                const on = sort?.id === c.id
                return (
                  <th
                    key={c.id}
                    className={`${c.align ? 'a-' + c.align : ''} ${c.sortable === false ? '' : 'sortable'}`}
                    onClick={() => toggleSort(c)}
                    aria-sort={on ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    {c.header}
                    {on && <span className="sort">{sort!.dir === 'asc' ? '▲' : '▼'}</span>}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={rowKey(r)} className={onRowClick ? 'clickable' : ''} onClick={onRowClick ? () => onRowClick(r) : undefined}>
                {visibleCols.map((c) => (
                  <td key={c.id} className={c.align ? 'a-' + c.align : ''}>
                    {c.render ? c.render(r) : (c.value(r) ?? '-')}
                  </td>
                ))}
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={visibleCols.length} className="empty-cell">{empty ?? 'Aucun résultat.'}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="dt-foot">
        <span>{processed.length} résultat{processed.length > 1 ? 's' : ''}{processed.length !== rows.length ? ` sur ${rows.length}` : ''}</span>
        <div className="dt-pager">
          <select value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(0) }} aria-label="Lignes par page">
            {[10, 25, 50, 100, 0].map((n) => (
              <option key={n} value={n}>{n === 0 ? 'Tout afficher' : `${n} / page`}</option>
            ))}
          </select>
          {size !== 0 && pages > 1 && (
            <>
              <button className="btn btn-ghost sm" disabled={cur === 0} onClick={() => setPage(cur - 1)}>Préc.</button>
              <span>{cur + 1} / {pages}</span>
              <button className="btn btn-ghost sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Suiv.</button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
