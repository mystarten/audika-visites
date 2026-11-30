import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useData } from '../data/store'
import { CountUp, ScoreCount, Card, Delta, Empty, Kpi, PageHeader, ProgressBar, RangeSelect, ScoreBadge } from '../components/ui'
import { BarList, TrendChart } from '../components/charts'
import { Col, DataTable } from '../components/DataTable'
import { ActionModal } from '../components/ActionModal'
import { Overview } from '../components/Overview'
import { CenterStat, aggregate, fmtQAvg, levelOf, periodSeries, questionAverages, weakPoints, Agg } from '../lib/stats'
import { fmtDate, fmtScore, todayISO } from '../lib/format'
import { roleOf } from '../lib/roles'
import type { Person, Visit } from '../lib/types'

interface Row {
  rs: Person
  stats: CenterStat[]
  agg: Agg
  open: number
}

export default function RegionHome() {
  const { id } = useParams()
  const { me, data, peopleById, regionsById, statsByCenter, settings, now, questions } = useData()
  const navigate = useNavigate()
  const [alertFor, setAlertFor] = useState<Visit | null>(null)
  const region = id ? regionsById.get(id) : undefined
  const role = roleOf(me)

  const rows = useMemo<Row[]>(() => {
    return data.people
      .filter((p) => p.role === 'RS' && p.region_id === id)
      .map((rs) => {
        const stats = data.centers.filter((c) => c.rs_id === rs.id).map((c) => statsByCenter.get(c.id)!).filter(Boolean)
        return { rs, stats, agg: aggregate(stats, settings), open: data.actions.filter((a) => a.assigned_to === rs.id && a.status !== 'done').length }
      })
      .sort((a, b) => a.rs.name.localeCompare(b.rs.name, 'fr'))
  }, [data, statsByCenter, settings, id])

  const all = useMemo(() => rows.flatMap((r) => r.stats), [rows])
  const agg = useMemo(() => aggregate(all, settings), [all, settings])
  const series = useMemo(() => periodSeries(all.flatMap((s) => s.visits), settings, now, 8), [all, settings, now])
  const rr = data.people.find((p) => p.role === 'RR' && p.region_id === id)
  const centerIds = useMemo(() => new Set(all.map((s) => s.center.id)), [all])
  const openActions = data.actions.filter((a) => centerIds.has(a.center_id) && a.status !== 'done')
  const overdue = openActions.filter((a) => a.due_date && a.due_date < todayISO()).length

  // matrice RS x question
  const matrix = useMemo(
    () => rows.map((r) => ({ r, q: questionAverages(r.stats.flatMap((s) => s.rangeVisits), questions) })),
    [rows, questions],
  )
  const qTotals = useMemo(() => questionAverages(all.flatMap((s) => s.rangeVisits), questions), [all, questions])

  // visites à signaler : dernière visite sous le seuil, sans action ouverte
  const toFlag = useMemo(() => {
    const out: { v: Visit; s: CenterStat }[] = []
    for (const s of all) {
      const v = s.last
      if (v && v.score < settings.warn_pct && !data.actions.some((a) => a.visit_id === v.id)) out.push({ v, s })
    }
    return out.sort((a, b) => a.v.score - b.v.score).slice(0, 8)
  }, [all, data.actions, settings])

  if (!region) return <Card><Empty>Région introuvable.</Empty></Card>

  const s5 = (p: number | null) => (p == null ? null : Math.round((p / 20) * 10) / 10)
  const cols: Col<Row>[] = [
    { id: 'rs', header: 'Responsable secteur', value: (r) => r.rs.name, render: (r) => <div className="two-line"><b>{r.rs.name}</b><span className="muted">{r.rs.sector_name}</span></div> },
    { id: 'sector', header: 'Secteur', value: (r) => r.rs.sector_name, hidden: true },
    { id: 'centers', header: 'Centres', value: (r) => r.agg.centers, align: 'right' },
    { id: 'done', header: 'Visités (période)', value: (r) => r.agg.done, align: 'right', render: (r) => <span>{r.agg.done} / {r.agg.centers}</span> },
    { id: 'cov', header: 'Couverture', value: (r) => Math.round(r.agg.coverage), filter: 'min', render: (r) => <div className="cov"><ProgressBar value={r.agg.coverage} /><span>{Math.round(r.agg.coverage)} %</span></div> },
    { id: 'avg', header: 'Score moyen', value: (r) => s5(r.agg.avg), filter: 'min', align: 'center', render: (r) => <ScoreBadge pct={r.agg.avg} size="sm" /> },
    { id: 'delta', header: 'Évolution', value: (r) => (r.agg.delta == null ? null : Math.round((r.agg.delta / 20) * 10) / 10), align: 'center', render: (r) => <Delta value={r.agg.delta} /> },
    { id: 'low', header: 'Centres sous seuil', value: (r) => r.agg.low, align: 'center', render: (r) => (r.agg.low ? <span className="pill pill-low">{r.agg.low}</span> : <span className="muted">0</span>) },
    { id: 'late', header: 'En retard', value: (r) => r.agg.late, align: 'center', render: (r) => (r.agg.late ? <span className="pill pill-ok">{r.agg.late}</span> : <span className="muted">0</span>) },
    { id: 'open', header: 'Actions ouvertes', value: (r) => r.open, align: 'center' },
  ]

  return (
    <>
      <PageHeader
        title={region.name}
        sub={<>Responsable région : <b>{rr?.name ?? '-'}</b> · {rows.length} secteurs · {all.length} centres</>}
        actions={<RangeSelect />}
        hero
      />

      <div className="kpis">
        <Kpi icon="trend" label="Score moyen de la région" tone={levelOf(agg.avg, settings)} value={<><ScoreCount pct={agg.avg} /><small>/5</small></>} sub={<><Delta value={agg.delta} /> <span className="muted">vs période précédente</span></>} />
        <Kpi icon="done" label="Couverture de la période" tone="brand" value={<><CountUp value={agg.done} /><small> / {agg.centers}</small></>} sub={<><ProgressBar value={agg.coverage} /><span className="muted">{Math.round(agg.coverage)} % des centres visités</span></>} />
        <Kpi icon="alert" label="Centres sous le seuil" tone={agg.low ? 'low' : 'good'} value={agg.low} sub={<span className="muted">dernier score &lt; {fmtScore(settings.warn_pct)}/5</span>} />
        <Kpi icon="bell" label="Actions ouvertes" tone={overdue ? 'low' : openActions.length ? 'ok' : null} value={openActions.length} sub={overdue ? <span className="neg">{overdue} en retard</span> : <Link to="/actions">Voir le suivi</Link>} onClick={() => navigate('/actions')} />
      </div>

      <Overview stats={all} agg={agg} />

      <Card title="Responsables secteur" className="flush">
        <DataTable rows={rows} columns={cols} rowKey={(r) => r.rs.id} onRowClick={(r) => navigate(`/secteur/${r.rs.id}`)} exportName={`secteurs-${region.name}`} pageSize={25} initialSort={{ id: 'avg', dir: 'desc' }} />
      </Card>

      <div className="grid-2">
        <Card title="Classement des secteurs (score moyen)">
          <BarList items={[...rows].sort((a, b) => (b.agg.avg ?? -1) - (a.agg.avg ?? -1)).map((r) => ({ label: `${r.rs.name} · ${r.rs.sector_name}`, pct: r.agg.avg }))} />
        </Card>
        <Card title="Évolution du score de la région"><TrendChart points={series} /></Card>
      </div>

      <Card title="Où ça pêche : score moyen par secteur et par question" className="flush">
        <div className="dt-scroll">
          <table className="heat">
            <thead>
              <tr>
                <th>Secteur</th>
                {questions.map((q) => <th key={q.id} className="a-center">{q.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {matrix.map(({ r, q }) => (
                <tr key={r.rs.id} className="clickable" onClick={() => navigate(`/secteur/${r.rs.id}`)}>
                  <td><b>{r.rs.name}</b> <span className="muted">· {r.rs.sector_name}</span></td>
                  {q.map((c) => {
                    const lv = levelOf(c.avg, settings)
                    return <td key={c.q.id} className={`a-center heat-cell ${lv ? 'lv-' + lv : ''}`}>{fmtQAvg(c.q, c.avg)}</td>
                  })}
                </tr>
              ))}
              <tr className="total">
                <td><b>Région</b></td>
                {qTotals.map((c) => {
                  const lv = levelOf(c.avg, settings)
                  return <td key={c.q.id} className={`a-center heat-cell ${lv ? 'lv-' + lv : ''}`}>{fmtQAvg(c.q, c.avg)}</td>
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {role.canAlert && (
        <Card title={`À signaler aux responsables secteur (${toFlag.length})`} right={<span className="muted">dernière visite sous {fmtScore(settings.warn_pct)}/5, sans signalement</span>}>
          {toFlag.length === 0 && <Empty>Rien à signaler pour le moment.</Empty>}
          <div className="tour">
            {toFlag.map(({ v, s }) => {
              const rs = peopleById.get(v.rs_id)
              return (
                <div className="tour-item" key={v.id} onClick={() => navigate(`/centre/${s.center.id}`)}>
                  <div className="tour-main">
                    <b>{s.center.name}</b>
                    <span className="muted">{rs?.name} · visite du {fmtDate(v.visited_at)} · {weakPoints(v, questions).map((q) => q.label).join(', ') || 'score global bas'}</span>
                  </div>
                  <ScoreBadge pct={v.score} size="sm" />
                  <button className="btn btn-primary sm" onClick={(e) => { e.stopPropagation(); setAlertFor(v) }}>Signaler</button>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      {alertFor && <ActionModal centerId={alertFor.center_id} visit={alertFor} onClose={() => setAlertFor(null)} />}
    </>
  )
}
