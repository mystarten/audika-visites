import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../data/store'
import { CountUp, ScoreCount, Card, Delta, Kpi, PageHeader, ProgressBar, RangeSelect, ScoreBadge } from '../components/ui'
import { BarList, TrendChart } from '../components/charts'
import { Col, DataTable } from '../components/DataTable'
import { Overview } from '../components/Overview'
import { Agg, CenterStat, aggregate, levelOf, periodSeries } from '../lib/stats'
import { fmtScore, todayISO } from '../lib/format'
import type { Person, Region } from '../lib/types'

interface Row {
  region: Region
  rr?: Person
  rsCount: number
  stats: CenterStat[]
  agg: Agg
  open: number
}

export default function National() {
  const { data, statsByCenter, settings, now } = useData()
  const navigate = useNavigate()

  const rows = useMemo<Row[]>(
    () =>
      data.regions.map((region) => {
        const rsIds = new Set(data.people.filter((p) => p.role === 'RS' && p.region_id === region.id).map((p) => p.id))
        const stats = data.centers.filter((c) => c.rs_id && rsIds.has(c.rs_id)).map((c) => statsByCenter.get(c.id)!).filter(Boolean)
        const ids = new Set(stats.map((s) => s.center.id))
        return {
          region,
          rr: data.people.find((p) => p.role === 'RR' && p.region_id === region.id),
          rsCount: rsIds.size,
          stats,
          agg: aggregate(stats, settings),
          open: data.actions.filter((a) => ids.has(a.center_id) && a.status !== 'done').length,
        }
      }),
    [data, statsByCenter, settings],
  )
  const all = useMemo(() => rows.flatMap((r) => r.stats), [rows])
  const agg = useMemo(() => aggregate(all, settings), [all, settings])
  const series = useMemo(() => periodSeries(all.flatMap((s) => s.visits), settings, now, 8), [all, settings, now])
  const openActions = data.actions.filter((a) => a.status !== 'done')
  const overdue = openActions.filter((a) => a.due_date && a.due_date < todayISO()).length
  const s5 = (p: number | null) => (p == null ? null : Math.round((p / 20) * 10) / 10)

  const cols: Col<Row>[] = [
    { id: 'region', header: 'Région', value: (r) => r.region.name, render: (r) => <b>{r.region.name}</b> },
    { id: 'rr', header: 'Responsable région', value: (r) => r.rr?.name },
    { id: 'rs', header: 'Secteurs', value: (r) => r.rsCount, align: 'right' },
    { id: 'centers', header: 'Centres', value: (r) => r.agg.centers, align: 'right' },
    { id: 'done', header: 'Visités (période)', value: (r) => r.agg.done, align: 'right', render: (r) => <span>{r.agg.done} / {r.agg.centers}</span> },
    { id: 'cov', header: 'Couverture', value: (r) => Math.round(r.agg.coverage), render: (r) => <div className="cov"><ProgressBar value={r.agg.coverage} /><span>{Math.round(r.agg.coverage)} %</span></div> },
    { id: 'avg', header: 'Score moyen', value: (r) => s5(r.agg.avg), align: 'center', render: (r) => <ScoreBadge pct={r.agg.avg} size="sm" /> },
    { id: 'delta', header: 'Évolution', value: (r) => (r.agg.delta == null ? null : Math.round((r.agg.delta / 20) * 10) / 10), align: 'center', render: (r) => <Delta value={r.agg.delta} /> },
    { id: 'low', header: 'Centres sous seuil', value: (r) => r.agg.low, align: 'center' },
    { id: 'open', header: 'Actions ouvertes', value: (r) => r.open, align: 'center' },
  ]

  return (
    <>
      <PageHeader title="Vue nationale" sub={`${data.regions.length} régions · ${all.length} centres`} actions={<RangeSelect />} hero />
      <div className="kpis">
        <Kpi icon="trend" label="Score moyen national" tone={levelOf(agg.avg, settings)} value={<><ScoreCount pct={agg.avg} /><small>/5</small></>} sub={<Delta value={agg.delta} />} />
        <Kpi icon="done" label="Couverture de la période" tone="brand" value={<><CountUp value={agg.done} /><small> / {agg.centers}</small></>} sub={<ProgressBar value={agg.coverage} />} />
        <Kpi icon="alert" label="Centres sous le seuil" tone={agg.low ? 'low' : 'good'} value={agg.low} />
        <Kpi icon="bell" label="Actions ouvertes" tone={overdue ? 'low' : null} value={openActions.length} sub={overdue ? <span className="neg">{overdue} en retard</span> : undefined} />
      </div>
      <Overview stats={all} agg={agg} />
      <Card title="Régions" className="flush">
        <DataTable rows={rows} columns={cols} rowKey={(r) => r.region.id} onRowClick={(r) => navigate(`/region/${r.region.id}`)} exportName="regions" initialSort={{ id: 'avg', dir: 'desc' }} />
      </Card>
      <div className="grid-2">
        <Card title="Classement des régions">
          <BarList items={[...rows].sort((a, b) => (b.agg.avg ?? -1) - (a.agg.avg ?? -1)).map((r) => ({ label: r.region.name, pct: r.agg.avg }))} />
        </Card>
        <Card title="Évolution nationale"><TrendChart points={series} /></Card>
      </div>
    </>
  )
}
