import { ReactNode, useEffect, useRef, useState } from 'react'
import { Level, Settings, levelOf, LEVEL_LABEL, STATUS_LABEL } from '../lib/stats'
import { fmtDelta, fmtScore } from '../lib/format'
import { RANGE_LABEL, Range, useData } from '../data/store'

const PATHS: Record<string, ReactNode> = {
  home: <><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></>,
  pin: <><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" /></>,
  clipboard: <><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><rect x="8" y="2" width="8" height="4" rx="1" /></>,
  bell: <><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></>,
  settings: <><line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" /><line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" /><line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" /><line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" /></>,
  plus: <><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></>,
  chevron: <polyline points="9 18 15 12 9 6" />,
  search: <><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></>,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></>,
  columns: <path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7m0-18H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7m0-18v18" />,
  filter: <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />,
  check: <polyline points="20 6 9 17 4 12" />,
  x: <><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></>,
  users: <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
  globe: <><circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></>,
  flag: <><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" /><line x1="4" y1="22" x2="4" y2="15" /></>,
  back: <polyline points="15 18 9 12 15 6" />,
  trend: <><polyline points="23 6 13.5 15.5 8.5 10.5 1 18" /><polyline points="17 6 23 6 23 12" /></>,
  done: <><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></>,
  target: <><circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" /></>,
  alert: <><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></>,
}

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[name]}
    </svg>
  )
}

export function ScoreBadge({ pct, size = 'md' }: { pct: number | null | undefined; size?: 'sm' | 'md' | 'lg' }) {
  const { settings } = useData()
  const lv = levelOf(pct, settings)
  return (
    <span className={`score score-${size} ${lv ? 'lv-' + lv : 'lv-none'}`} title={lv ? LEVEL_LABEL[lv] : 'Pas de visite'}>
      {fmtScore(pct)}
      {pct != null && <small>/5</small>}
    </span>
  )
}

export function LevelPill({ level }: { level: Level | null }) {
  if (!level) return <span className="pill pill-none">-</span>
  return <span className={`pill pill-${level}`}>{LEVEL_LABEL[level]}</span>
}

export function StatusPill({ status }: { status: 'done' | 'todo' | 'late' }) {
  return <span className={`pill st-${status}`}>{STATUS_LABEL[status]}</span>
}

export function Delta({ value }: { value: number | null | undefined }) {
  const t = fmtDelta(value)
  if (t == null) return <span className="delta muted">-</span>
  const cls = t === '0,0' ? 'flat' : value! > 0 ? 'up' : 'down'
  return <span className={`delta ${cls}`}>{cls === 'up' ? '▲' : cls === 'down' ? '▼' : '■'} {t}</span>
}

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

export function Kpi({ label, value, sub, tone, onClick, icon }: { label: string; value: ReactNode; sub?: ReactNode; tone?: Level | 'brand' | null; onClick?: () => void; icon?: string }) {
  return (
    <div className={`kpi ${tone ? 'kpi-' + tone : ''} ${onClick ? 'clickable' : ''}`} onClick={onClick}>
      {icon && <span className="kpi-ic"><Icon name={icon} size={18} /></span>}
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {sub != null && <div className="kpi-sub">{sub}</div>}
    </div>
  )
}

export function PageHeader({ title, sub, actions, back, hero }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; back?: ReactNode; hero?: boolean }) {
  return (
    <div className={`page-head ${hero ? 'hero' : ''}`}>
      <div>
        {back}
        <h1>{title}</h1>
        {sub && <div className="muted">{sub}</div>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  )
}

export function RangeSelect() {
  const { range, setRange } = useData()
  return (
    <div className="range-wrap">
    <div className="seg" role="group" aria-label="Période d'analyse">
      {([28, 84, 0] as Range[]).map((r) => (
        <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>
          {RANGE_LABEL[r]}
        </button>
      ))}
    </div>
    <small className="range-note">Concerne le score moyen et les tendances. Couverture et tournée : semaine en cours.</small>
    </div>
  )
}

/** Explication du score, affichée là où il apparaît. */
export function ScoreHelp() {
  const { settings } = useData()
  const pct = (p: number) => (p / 20).toFixed(1).replace('.', ',')
  return (
    <details className="score-help">
      <summary>Comment est calculé le score ?</summary>
      <div>
        Chaque réponse est convertie sur 100 : note 1 à 5 (x 20), note 1 à 10 (x 10), Oui = 100, Non = 0, choix de liste = points définis dans Réglages. Le score de la visite est la moyenne de ces réponses, affichée sur 5 (toutes les questions pèsent pareil, sauf poids modifié).
        <br />
        <b>Niveaux</b> : Bon à partir de {pct(settings.good_pct)}/5 · À surveiller entre {pct(settings.warn_pct)} et {pct(settings.good_pct)} · Critique sous {pct(settings.warn_pct)}/5.
      </div>
    </details>
  )
}

export function Card({ title, right, children, className = '' }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {(title || right) && (
        <div className="card-head">
          <h2>{title}</h2>
          {right}
        </div>
      )}
      {children}
    </section>
  )
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer">
            <Icon name="x" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

export function thresholdsOf(s: Settings) {
  return { good: s.good_pct, warn: s.warn_pct }
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Nombre animé au premier affichage uniquement ; les mises à jour suivantes sont directes (pas de valeur figée). */
export function CountUp({ value, decimals = 0, duration = 900 }: { value: number | null | undefined; decimals?: number; duration?: number }) {
  const [shown, setShown] = useState<number>(value ?? 0)
  const first = useRef(true)
  useEffect(() => {
    if (value == null) return
    if (!first.current || reduced()) {
      first.current = false
      setShown(value)
      return
    }
    first.current = false
    const start = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration)
      const e = 1 - Math.pow(1 - p, 3)
      setShown(value * e)
      if (p < 1) raf = requestAnimationFrame(tick)
      else setShown(value)
    }
    setShown(0)
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration])
  if (value == null || Number.isNaN(value)) return <>-</>
  return <>{shown.toLocaleString('fr-FR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</>
}

/** Score (pct 0-100) affiché sur 5 avec animation. */
export function ScoreCount({ pct }: { pct: number | null | undefined }) {
  return <CountUp value={pct == null ? null : pct / 20} decimals={1} />
}
