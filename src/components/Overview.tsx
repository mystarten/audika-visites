import { useData } from '../data/store'
import { Card } from './ui'
import { DistBar, Donut } from './charts'
import { Agg, CenterStat, levelOf } from '../lib/stats'

/** Couverture et répartition des centres. Le score moyen n'est affiché qu'une fois, en haut de page. */
export function Overview({ stats, agg }: { stats: CenterStat[]; agg: Agg }) {
  const { settings } = useData()
  const c = { good: 0, ok: 0, low: 0, none: 0 }
  for (const s of stats) c[levelOf(s.lastScore, settings) ?? 'none']++
  return (
    <div className="overview two">
      <Card title="Couverture de la semaine en cours">
        <div className="center-box">
          <Donut value={agg.coverage} center={`${Math.round(agg.coverage)} %`} sub={`${agg.done} / ${agg.centers} centres`} />
        </div>
      </Card>
      <Card title="Niveau des centres (dernier score)">
        <DistBar items={[
          { label: 'Bon', count: c.good, cls: 'good' },
          { label: 'À surveiller', count: c.ok, cls: 'ok' },
          { label: 'Critique', count: c.low, cls: 'low' },
          { label: 'Sans visite enregistrée', count: c.none, cls: 'none' },
        ]} />
      </Card>
    </div>
  )
}
