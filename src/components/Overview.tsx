import { useData } from '../data/store'
import { Card } from './ui'
import { DistBar, Donut, Gauge } from './charts'
import { Agg, CenterStat, levelOf } from '../lib/stats'

/** Trois visuels d'ensemble : score moyen, couverture de la période, niveau des centres. */
export function Overview({ stats, agg }: { stats: CenterStat[]; agg: Agg }) {
  const { settings } = useData()
  const c = { good: 0, ok: 0, low: 0, none: 0 }
  for (const s of stats) c[levelOf(s.lastScore, settings) ?? 'none']++
  return (
    <div className="overview">
      <Card title="Score moyen"><Gauge pct={agg.avg} /></Card>
      <Card title="Couverture de la période">
        <div className="center-box">
          <Donut value={agg.coverage} center={`${Math.round(agg.coverage)} %`} sub={`${agg.done} / ${agg.centers} centres`} />
        </div>
      </Card>
      <Card title="Niveau des centres (dernier score)">
        <DistBar items={[
          { label: 'Bon', count: c.good, cls: 'good' },
          { label: 'À surveiller', count: c.ok, cls: 'ok' },
          { label: 'Critique', count: c.low, cls: 'low' },
          { label: 'Jamais visité', count: c.none, cls: 'none' },
        ]} />
      </Card>
    </div>
  )
}
