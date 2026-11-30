import { ReactNode, useEffect, useId, useState } from 'react'
import { useData } from '../data/store'
import { fmtScore } from '../lib/format'
import { SeriesPoint, QAvg, levelOf, fmtQAvg } from '../lib/stats'

/** Mini courbe pour les tableaux. values en pct 0-100. */
export function Sparkline({ values, w = 72, h = 22 }: { values: number[]; w?: number; h?: number }) {
  if (values.length < 2) return <span className="muted">-</span>
  const min = 20
  const max = 100
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * (w - 4) + 2},${h - 2 - ((v - min) / (max - min)) * (h - 4)}`)
  const last = values[values.length - 1]
  const lastPt = pts[pts.length - 1].split(',')
  return (
    <svg width={w} height={h} className="spark" aria-hidden>
      <polyline points={pts.join(' ')} fill="none" stroke="var(--blue)" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lastPt[0]} cy={lastPt[1]} r="2.4" fill="var(--blue)" />
      <title>{values.map((v) => fmtScore(v)).join(' · ')} (dernier : {fmtScore(last)})</title>
    </svg>
  )
}

/** Courbe de tendance : aire dégradée, tracé animé, lignes de seuil. */
export function TrendChart({ points, height = 190 }: { points: SeriesPoint[]; height?: number }) {
  const { settings } = useData()
  const gid = useId().replace(/:/g, '')
  const W = 520
  const H = height
  const pad = { l: 30, r: 12, t: 12, b: 24 }
  const yMin = 40
  const yMax = 100
  const x = (i: number) => pad.l + (points.length === 1 ? (W - pad.l - pad.r) / 2 : (i / (points.length - 1)) * (W - pad.l - pad.r))
  const y = (v: number) => pad.t + (1 - (v - yMin) / (yMax - yMin)) * (H - pad.t - pad.b)
  const defined = points.map((p, i) => (p.value == null ? null : { x: x(i), y: y(p.value), v: p.value, p }))
  const segs: { x: number; y: number }[][] = []
  let cur: { x: number; y: number }[] = []
  for (const d of defined) {
    if (d) cur.push({ x: d.x, y: d.y })
    else if (cur.length) {
      segs.push(cur)
      cur = []
    }
  }
  if (cur.length) segs.push(cur)
  const base = H - pad.b
  const ticks = [50, 60, 70, 80, 90, 100]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Évolution du score moyen par période">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--blue)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--blue)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--line)" />
          <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className="axis">{fmtScore(t)}</text>
        </g>
      ))}
      <line x1={pad.l} x2={W - pad.r} y1={y(settings.good_pct)} y2={y(settings.good_pct)} stroke="var(--good)" strokeDasharray="4 4" />
      <line x1={pad.l} x2={W - pad.r} y1={y(settings.warn_pct)} y2={y(settings.warn_pct)} stroke="var(--low)" strokeDasharray="4 4" />
      {segs.map((sg, i) => (
        <g key={i}>
          {sg.length > 1 && (
            <polygon className="area" fill={`url(#${gid})`} points={`${sg[0].x},${base} ${sg.map((p) => `${p.x},${p.y}`).join(' ')} ${sg[sg.length - 1].x},${base}`} />
          )}
          <polyline className="draw" pathLength={1} points={sg.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="var(--blue)" strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round" />
        </g>
      ))}
      {defined.map((d, i) =>
        d ? (
          <circle key={i} className="dot" style={{ animationDelay: `${0.5 + i * 0.07}s` }} cx={d.x} cy={d.y} r="4.5" fill="#fff" stroke="var(--blue)" strokeWidth="2.5">
            <title>{`${d.p.label} : ${fmtScore(d.v)}/5 (${d.p.count} visite${d.p.count > 1 ? 's' : ''})`}</title>
          </circle>
        ) : null,
      )}
      {points.map((p, i) => (
        <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className="axis">{p.label}</text>
      ))}
    </svg>
  )
}

/** Anneau de progression animé (0-100). */
export function Donut({ value, center, sub, size = 132 }: { value: number; center: ReactNode; sub?: string; size?: number }) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setOn(true), 60)
    return () => clearTimeout(t)
  }, [])
  const r = 48
  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" aria-hidden>
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--blue-50)" strokeWidth="13" />
        <circle
          cx="60" cy="60" r={r} fill="none" stroke="var(--blue)" strokeWidth="13" strokeLinecap="round"
          pathLength={100} strokeDasharray="100" strokeDashoffset={on ? 100 - Math.max(0, Math.min(100, value)) : 100}
          transform="rotate(-90 60 60)" style={{ transition: 'stroke-dashoffset 1.1s cubic-bezier(.2,.7,.2,1)' }}
        />
      </svg>
      <div className="donut-c">
        <b>{center}</b>
        {sub && <small>{sub}</small>}
      </div>
    </div>
  )
}

/** Jauge en demi-cercle pour le score moyen (pct 0-100). */
export function Gauge({ pct }: { pct: number | null | undefined }) {
  const { settings } = useData()
  const [on, setOn] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setOn(true), 60)
    return () => clearTimeout(t)
  }, [])
  const lv = levelOf(pct, settings)
  const v = pct == null ? 0 : Math.max(0, Math.min(100, pct))
  const d = 'M 20 100 A 80 80 0 0 1 180 100'
  return (
    <div className="gauge">
      <svg viewBox="0 0 200 112" aria-hidden>
        <path d={d} fill="none" stroke="var(--blue-50)" strokeWidth="16" strokeLinecap="round" />
        <path
          d={d} fill="none" strokeWidth="16" strokeLinecap="round" pathLength={100} strokeDasharray="100"
          strokeDashoffset={on ? 100 - v : 100} className={`gauge-fill ${lv ? 'lv-' + lv : ''}`}
          style={{ transition: 'stroke-dashoffset 1.2s cubic-bezier(.2,.7,.2,1)' }}
        />
      </svg>
      <div className="gauge-c">
        <b className={lv ? 'tx-' + lv : ''}>{fmtScore(pct)}<small>/5</small></b>
      </div>
    </div>
  )
}

/** Barre empilée : répartition des centres par niveau. */
export function DistBar({ items }: { items: { label: string; count: number; cls: string }[] }) {
  const total = items.reduce((a, b) => a + b.count, 0) || 1
  return (
    <div className="dist">
      <div className="dist-bar">
        {items.map((it) => (it.count ? <i key={it.label} className={`seg-${it.cls}`} style={{ flexGrow: it.count }} title={`${it.label} : ${it.count}`} /> : null))}
      </div>
      <div className="dist-legend">
        {items.map((it) => (
          <div key={it.label}>
            <span className={`dot-${it.cls}`} />
            <b>{it.count}</b> {it.label} <small className="muted">({Math.round((it.count / total) * 100)} %)</small>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Barres horizontales : moyenne par question / classement. */
export function BarList({ items }: { items: { label: string; pct: number | null; right?: string; hint?: string }[] }) {
  const { settings } = useData()
  return (
    <div className="bars">
      {items.map((it, i) => {
        const lv = levelOf(it.pct, settings)
        return (
          <div className="bar-row" key={i} title={it.hint}>
            <div className="bar-label">{it.label}</div>
            <div className="bar-track">
              <div className={`bar-fill ${lv ? 'lv-' + lv : ''}`} style={{ width: `${it.pct ?? 0}%` }} />
              <i className="bar-mark" style={{ left: `${settings.warn_pct}%` }} />
              <i className="bar-mark good" style={{ left: `${settings.good_pct}%` }} />
            </div>
            <div className="bar-val">{it.right ?? fmtScore(it.pct)}</div>
          </div>
        )
      })}
    </div>
  )
}

export function QuestionBars({ data }: { data: QAvg[] }) {
  return (
    <BarList
      items={data.map((d) => ({
        label: d.q.label,
        pct: d.avg,
        right: fmtQAvg(d.q, d.avg),
        hint: `${d.n} réponse(s)`,
      }))}
    />
  )
}
