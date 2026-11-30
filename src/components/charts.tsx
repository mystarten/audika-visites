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

/** Courbe de tendance avec lignes de seuil. */
export function TrendChart({ points, height = 190 }: { points: SeriesPoint[]; height?: number }) {
  const { settings } = useData()
  const W = 520
  const H = height
  const pad = { l: 30, r: 12, t: 12, b: 24 }
  const yMin = 40
  const yMax = 100
  const x = (i: number) => pad.l + (points.length === 1 ? (W - pad.l - pad.r) / 2 : (i / (points.length - 1)) * (W - pad.l - pad.r))
  const y = (v: number) => pad.t + (1 - (v - yMin) / (yMax - yMin)) * (H - pad.t - pad.b)
  const defined = points.map((p, i) => (p.value == null ? null : { x: x(i), y: y(p.value), v: p.value, p }))
  const segs: string[] = []
  let cur: string[] = []
  for (const d of defined) {
    if (d) cur.push(`${d.x},${d.y}`)
    else if (cur.length) {
      segs.push(cur.join(' '))
      cur = []
    }
  }
  if (cur.length) segs.push(cur.join(' '))
  const ticks = [50, 60, 70, 80, 90, 100]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Évolution du score moyen par période">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--line)" />
          <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className="axis">{fmtScore(t)}</text>
        </g>
      ))}
      <line x1={pad.l} x2={W - pad.r} y1={y(settings.good_pct)} y2={y(settings.good_pct)} stroke="var(--good)" strokeDasharray="4 4" />
      <line x1={pad.l} x2={W - pad.r} y1={y(settings.warn_pct)} y2={y(settings.warn_pct)} stroke="var(--low)" strokeDasharray="4 4" />
      {segs.map((s, i) => (
        <polyline key={i} points={s} fill="none" stroke="var(--blue)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {defined.map((d, i) =>
        d ? (
          <circle key={i} cx={d.x} cy={d.y} r="4" fill="#fff" stroke="var(--blue)" strokeWidth="2.5">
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
