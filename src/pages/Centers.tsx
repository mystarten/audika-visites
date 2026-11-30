import { useMemo } from 'react'
import { useData } from '../data/store'
import { Card, PageHeader, RangeSelect } from '../components/ui'
import { CenterTable } from '../components/CenterTable'
import { roleOf } from '../lib/roles'

export default function Centers() {
  const { me, scopeCenters, statsByCenter } = useData()
  const role = roleOf(me)
  const stats = useMemo(() => scopeCenters.map((c) => statsByCenter.get(c.id)!).filter(Boolean), [scopeCenters, statsByCenter])
  return (
    <>
      <PageHeader
        title="Centres"
        sub={role.scope === 'self' ? 'Vos centres' : role.scope === 'region' ? 'Tous les centres de votre région' : 'Tous les centres'}
        actions={<RangeSelect />}
      />
      <Card className="flush">
        <CenterTable stats={stats} showRs={role.scope !== 'self'} showRegion={role.scope === 'all'} />
      </Card>
    </>
  )
}
