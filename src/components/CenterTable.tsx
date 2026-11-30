import { useNavigate } from 'react-router-dom'
import { DataTable, Col } from './DataTable'
import { Delta, ScoreBadge, StatusPill } from './ui'
import { Sparkline } from './charts'
import { useData } from '../data/store'
import { CenterStat, LEVEL_LABEL, STATUS_LABEL, levelOf } from '../lib/stats'
import { fmtDate, fmtMonth, fmtNum, relDays } from '../lib/format'

const s5 = (pct: number | null) => (pct == null ? null : Math.round((pct / 20) * 10) / 10)

export function CenterTable({ stats, showRs = true, showRegion = false, exportName = 'centres' }: { stats: CenterStat[]; showRs?: boolean; showRegion?: boolean; exportName?: string }) {
  const { settings, peopleById, regionsById, openActionsFor, now, indicatorsFor } = useData()
  const navigate = useNavigate()

  const rsOf = (c: CenterStat) => (c.center.rs_id ? peopleById.get(c.center.rs_id) : undefined)

  const cols: Col<CenterStat>[] = [
    { id: 'code', header: 'Code', value: (c) => c.center.code },
    { id: 'name', header: 'Centre', value: (c) => c.center.name, render: (c) => <b>{c.center.name}</b> },
    { id: 'city', header: 'Ville', value: (c) => c.center.city },
    { id: 'dep', header: 'Dép.', value: (c) => c.center.department, filter: 'select', hidden: true },
    ...(showRegion
      ? [{ id: 'region', header: 'Région', value: (c: CenterStat) => regionsById.get(rsOf(c)?.region_id ?? '')?.name ?? '', filter: 'select' as const }]
      : []),
    ...(showRs
      ? [{ id: 'rs', header: 'Responsable secteur', value: (c: CenterStat) => rsOf(c)?.name ?? '', filter: 'select' as const }]
      : []),
    { id: 'status', header: 'Cette période', value: (c) => STATUS_LABEL[c.status], filter: 'select', render: (c) => <StatusPill status={c.status} /> },
    { id: 'last', header: 'Dernière visite', value: (c) => c.last?.visited_at.slice(0, 10) ?? null, render: (c) => (c.last ? <span title={fmtDate(c.last.visited_at)}>{relDays(c.last.visited_at, now)}</span> : <span className="muted">jamais</span>) },
    { id: 'lastScore', header: 'Dernier score', value: (c) => s5(c.lastScore), filter: 'min', align: 'center', render: (c) => <ScoreBadge pct={c.lastScore} size="sm" /> },
    { id: 'avg', header: 'Moyenne', value: (c) => s5(c.avg), filter: 'min', align: 'center', render: (c) => <ScoreBadge pct={c.avg} size="sm" /> },
    { id: 'trend', header: 'Évolution', value: (c) => (c.trend == null ? null : Math.round((c.trend / 20) * 10) / 10), align: 'center', render: (c) => <Delta value={c.trend} /> },
    { id: 'spark', header: 'Historique', value: () => null, sortable: false, noExport: true, render: (c) => <Sparkline values={c.spark} /> },
    { id: 'level', header: 'Niveau', value: (c) => { const l = levelOf(c.lastScore, settings); return l ? LEVEL_LABEL[l] : '' }, filter: 'select', hidden: true },
    { id: 'count', header: 'Nb visites', value: (c) => c.count, align: 'right', hidden: true },
    { id: 'actions', header: 'Actions ouvertes', value: (c) => openActionsFor(c.center.id).length, filter: 'min', align: 'center', render: (c) => { const n = openActionsFor(c.center.id).length; return n ? <span className="pill pill-low">{n}</span> : <span className="muted">0</span> } },
    { id: 'imonth', header: 'Mois des indicateurs', value: (c) => indicatorsFor(c.center).month, render: (c) => fmtMonth(indicatorsFor(c.center).month), hidden: true },
    ...settings.indicator_labels.map((l, k) => ({
      id: 'ind' + k,
      header: l.label,
      value: (c: CenterStat) => indicatorsFor(c.center).items[k]?.value ?? null,
      render: (c: CenterStat) => fmtNum(indicatorsFor(c.center).items[k]?.value),
      align: 'right' as const,
      filter: 'min' as const,
      hidden: true,
    })),
    { id: 'addr', header: 'Adresse', value: (c) => c.center.address, hidden: true },
  ]

  return <DataTable rows={stats} columns={cols} rowKey={(c) => c.center.id} onRowClick={(c) => navigate(`/centre/${c.center.id}`)} exportName={exportName} searchPlaceholder="Rechercher un centre, une ville, un responsable..." />
}
