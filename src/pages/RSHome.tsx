import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useData } from '../data/store'
import { CountUp, ScoreCount, Card, Delta, Empty, Icon, Kpi, PageHeader, ProgressBar, RangeSelect, ScoreBadge, StatusPill } from '../components/ui'
import { QuestionBars, TrendChart } from '../components/charts'
import { CenterTable } from '../components/CenterTable'
import { Overview } from '../components/Overview'
import { aggregate, levelOf, periodSeries, questionAverages } from '../lib/stats'
import { addDays, periodFor } from '../lib/period'
import { fmtScore, fmtShort, relDays } from '../lib/format'
import { roleOf } from '../lib/roles'

export default function RSHome() {
  const { id } = useParams()
  const { me, peopleById, regionsById, data, statsByCenter, settings, now, questions, range } = useData()
  const navigate = useNavigate()
  const [tab, setTab] = useState<'todo' | 'done' | 'all'>('todo')
  const rs = id ? peopleById.get(id) : undefined

  const stats = useMemo(
    () => data.centers.filter((c) => c.rs_id === id).map((c) => statsByCenter.get(c.id)!).filter(Boolean),
    [data.centers, statsByCenter, id],
  )
  const agg = useMemo(() => aggregate(stats, settings), [stats, settings])
  const series = useMemo(() => periodSeries(stats.flatMap((s) => s.visits), settings, now, 8), [stats, settings, now])
  const qavg = useMemo(() => questionAverages(stats.flatMap((s) => s.rangeVisits), questions), [stats, questions])

  if (!rs) return <Card><Empty>Responsable secteur introuvable.</Empty></Card>

  const role = roleOf(me)
  const canVisit = role.canCreateVisit && (me?.id === rs.id || role.canAdmin || (role.scope === 'region' && me?.region_id === rs.region_id))
  const region = regionsById.get(rs.region_id ?? '')
  const period = periodFor(now, settings.cycle_days, settings.cycle_anchor)
  const todo = stats.filter((s) => !s.doneNow)
  const late = stats.filter((s) => s.status === 'late').length
  const myActions = data.actions.filter((a) => a.assigned_to === rs.id && a.status !== 'done')
  const lv = levelOf(agg.avg, settings)

  const list = (tab === 'todo' ? todo : tab === 'done' ? stats.filter((s) => s.doneNow) : stats)
    .slice()
    .sort((a, b) => {
      const rank = (s: typeof a) => (s.status === 'late' ? 0 : s.status === 'todo' ? 1 : 2)
      if (rank(a) !== rank(b)) return rank(a) - rank(b)
      return (b.daysSince ?? 9999) - (a.daysSince ?? 9999)
    })

  return (
    <>
      <PageHeader
        back={role.level > 10 && rs.region_id ? <Link to={`/region/${rs.region_id}`} className="back"><Icon name="back" size={16} /> {region?.name ?? 'Région'}</Link> : undefined}
        title={<>{rs.name}</>}
        sub={<>Secteur <b>{rs.sector_name}</b> · {region?.name} · {stats.length} centres</>}
        actions={<RangeSelect />}
        hero
      />

      <div className="kpis">
        <Kpi icon="trend" label={`Score moyen (${range ? (range === 28 ? '4 sem.' : '12 sem.') : 'tout'})`} tone={lv} value={<><ScoreCount pct={agg.avg} /><small>/5</small></>} sub={<><Delta value={agg.delta} /> <span className="muted">vs période précédente</span></>} />
        <Kpi
          label="Centres visités (période)"
          tone="brand"
          value={<><CountUp value={agg.done} /><small> / {agg.centers}</small></>}
          sub={<><ProgressBar value={agg.coverage} label="Couverture" /><span className="muted">du {fmtShort(period.start)} au {fmtShort(addDays(period.end, -1))}</span></>}
        />
        <Kpi icon="target" label="Reste à visiter" tone={late ? 'low' : null} value={agg.centers - agg.done} sub={late ? <span className="neg">dont {late} en retard (2 périodes sans visite)</span> : <span className="muted">aucun retard</span>} />
        <Kpi icon="bell" label="Actions à traiter" tone={myActions.length ? 'ok' : null} value={myActions.length} sub={<Link to="/actions">Voir les actions</Link>} onClick={() => navigate('/actions')} />
      </div>

      <Overview stats={stats} agg={agg} />

      <div className="grid-2">
        <Card
          title="Ma tournée"
          right={
            <div className="seg">
              <button className={tab === 'todo' ? 'on' : ''} onClick={() => setTab('todo')}>À visiter ({todo.length})</button>
              <button className={tab === 'done' ? 'on' : ''} onClick={() => setTab('done')}>Faits ({stats.length - todo.length})</button>
              <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>Tous</button>
            </div>
          }
        >
          <div className="tour">
            {list.length === 0 && <Empty>{tab === 'todo' ? 'Tous les centres ont été visités sur cette période.' : 'Aucun centre.'}</Empty>}
            {list.slice(0, tab === 'all' ? 200 : 60).map((s) => (
              <div className="tour-item" key={s.center.id} onClick={() => navigate(`/centre/${s.center.id}`)}>
                <div className="tour-main">
                  <b>{s.center.name}</b>
                  <span className="muted">{s.center.city} · dernière visite {relDays(s.last?.visited_at, now)}</span>
                </div>
                <StatusPill status={s.status} />
                <ScoreBadge pct={s.lastScore} size="sm" />
                {canVisit && !s.doneNow ? (
                  <button className="btn btn-primary sm" onClick={(e) => { e.stopPropagation(); navigate(`/visite/nouvelle?centre=${s.center.id}`) }}>Visiter</button>
                ) : (
                  <Icon name="chevron" size={18} />
                )}
              </div>
            ))}
          </div>
        </Card>

        <div className="stack">
          <Card title="Score moyen par période"><TrendChart points={series} /></Card>
          <Card title="Points forts et points faibles"><QuestionBars data={qavg} /></Card>
        </div>
      </div>

      <Card title="Tous mes centres" className="flush">
        <CenterTable stats={stats} showRs={false} exportName={`centres-${rs.name}`} />
      </Card>
    </>
  )
}
