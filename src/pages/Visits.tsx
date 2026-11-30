import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../data/store'
import { Card, Icon, PageHeader, ScoreBadge } from '../components/ui'
import { Col, DataTable } from '../components/DataTable'
import { ActionModal } from '../components/ActionModal'
import { LEVEL_LABEL, answerLabel, levelOf, normalize } from '../lib/stats'
import { fmtDateTime, fmtMonth } from '../lib/format'
import { downloadCsv, toCsv } from '../lib/csv'
import { roleOf } from '../lib/roles'
import type { Visit } from '../lib/types'

/** Base des visites : une ligne par visite, une colonne par question, prête pour l'analyse. */
export default function Visits() {
  const { me, scopeVisits, centersById, peopleById, regionsById, questions, settings, data } = useData()
  const navigate = useNavigate()
  const [alertFor, setAlertFor] = useState<Visit | null>(null)
  const role = roleOf(me)

  const rows = useMemo(() => [...scopeVisits].sort((a, b) => b.visited_at.localeCompare(a.visited_at)), [scopeVisits])
  const flagged = useMemo(() => new Set(data.actions.map((a) => a.visit_id).filter(Boolean) as string[]), [data.actions])
  const state = (v: Visit) => (flagged.has(v.id) ? 'Signalée' : v.score < settings.warn_pct ? 'À signaler' : '')
  const s5 = (p: number) => Math.round((p / 20) * 10) / 10
  const rsOf = (v: Visit) => peopleById.get(v.rs_id)
  const region = (v: Visit) => v.snapshot?.region ?? regionsById.get(rsOf(v)?.region_id ?? '')?.name ?? ''
  const sector = (v: Visit) => v.snapshot?.sector ?? rsOf(v)?.sector_name ?? ''
  const code = (v: Visit) => v.snapshot?.center_code ?? centersById.get(v.center_id)?.code ?? ''
  const by = (v: Visit) => peopleById.get(v.visited_by ?? v.rs_id)?.name ?? ''
  const ind = settings.indicator_labels

  const cols: Col<Visit>[] = [
    { id: 'date', header: 'Date', value: (v) => v.visited_at, render: (v) => fmtDateTime(v.visited_at) },
    { id: 'code', header: 'Code centre', value: (v) => code(v), render: (v) => <b>{code(v) || centersById.get(v.center_id)?.name}</b> },
    { id: 'center', header: 'Centre', value: (v) => centersById.get(v.center_id)?.name, hidden: true },
    { id: 'region', header: 'Région', value: (v) => region(v), filter: 'select' },
    { id: 'sector', header: 'Secteur', value: (v) => sector(v), filter: 'select' },
    { id: 'by', header: 'Visite faite par', value: (v) => by(v), filter: 'select' },
    { id: 'score', header: 'Score', value: (v) => s5(v.score), filter: 'min', align: 'center', render: (v) => <ScoreBadge pct={v.score} size="sm" /> },
    { id: 'level', header: 'Niveau', value: (v) => { const l = levelOf(v.score, settings); return l ? LEVEL_LABEL[l] : '' }, filter: 'select', hidden: true },
    ...questions.map((q) => ({ id: 'q' + q.id, header: q.label, value: (v: Visit) => answerLabel(q, v.answers[q.id]), filter: q.type === 'scale5' || q.type === 'scale10' ? undefined : ('select' as const), align: 'center' as const })),
    { id: 'imonth', header: 'Mois indicateurs', value: (v) => v.snapshot?.indicators?.month ?? null, render: (v) => fmtMonth(v.snapshot?.indicators?.month), hidden: true },
    ...ind.map((l) => ({ id: 'snap' + l.key, header: `${l.label} (à la visite)`, value: (v: Visit) => v.snapshot?.indicators?.[l.key] ?? null, align: 'right' as const, hidden: true })),
    { id: 'comment', header: 'Commentaire', value: (v) => v.comment, hidden: true },
    {
      id: 'state',
      header: 'Suivi',
      value: (v) => state(v),
      filter: 'select',
      render: (v) =>
        state(v) === 'Signalée' ? <span className="pill pill-ok">Signalée</span>
        : state(v) === 'À signaler' ? (
          role.canAlert ? <button className="btn btn-primary sm" onClick={(e) => { e.stopPropagation(); setAlertFor(v) }}>Signaler</button> : <span className="pill pill-low">Score bas</span>
        ) : <span className="muted">-</span>,
    },
  ]

  /** Export complet : 1 ligne par visite, toutes les colonnes, quelles que soient les colonnes affichées. */
  const exportWide = () => {
    const headers = ['ID visite', 'Date', 'Région', 'Secteur', 'Code centre', 'Visite faite par', 'RS du centre', ...questions.map((q) => q.label), 'Score (/100)', 'Commentaire', 'Mois indicateurs', ...ind.map((l) => l.label)]
    const body = rows.map((v) => [
      v.id, v.visited_at, region(v), sector(v), code(v), by(v), rsOf(v)?.name ?? '',
      ...questions.map((q) => answerLabel(q, v.answers[q.id])),
      Math.round(v.score * 10) / 10, v.comment ?? '', v.snapshot?.indicators?.month?.slice(0, 7) ?? '',
      ...ind.map((l) => v.snapshot?.indicators?.[l.key] ?? null),
    ])
    downloadCsv('base-visites.csv', toCsv(headers, body))
  }

  /** Export "long" : 1 ligne par réponse (idéal pour Power BI / tableaux croisés). */
  const exportLong = () => {
    const headers = ['ID visite', 'Date', 'Région', 'Secteur', 'Code centre', 'Visite faite par', 'Question', 'Type', 'Réponse', 'Valeur brute', 'Score réponse (%)', 'Mois indicateurs', ...ind.map((l) => l.label)]
    const body: (string | number | null)[][] = []
    for (const v of rows)
      for (const q of questions) {
        const raw = v.answers[q.id]
        if (raw == null) continue
        const n = normalize(q, raw)
        body.push([
          v.id, v.visited_at, region(v), sector(v), code(v), by(v), q.label, q.type, answerLabel(q, raw), String(raw),
          n == null ? null : Math.round(n * 100), v.snapshot?.indicators?.month?.slice(0, 7) ?? '', ...ind.map((l) => v.snapshot?.indicators?.[l.key] ?? null),
        ])
      }
    downloadCsv('base-reponses-detail.csv', toCsv(headers, body))
  }

  return (
    <>
      <PageHeader title="Base des visites" sub={`${rows.length} visites enregistrées dans votre périmètre. Une ligne par visite, une colonne par question.`} />
      <Card className="flush">
        <DataTable
          rows={rows}
          columns={cols}
          rowKey={(v) => v.id}
          onRowClick={(v) => navigate(`/centre/${v.center_id}`)}
          exportName="visites"
          initialSort={{ id: 'date', dir: 'desc' }}
          searchPlaceholder="Rechercher un centre, un secteur, un commentaire..."
          toolbar={
            <>
              <button className="btn btn-ghost" onClick={exportWide} title="Toutes les colonnes, une ligne par visite"><Icon name="download" size={16} /> Base complète (CSV)</button>
              <button className="btn btn-ghost" onClick={exportLong} title="Une ligne par réponse, pour Power BI / tableaux croisés"><Icon name="download" size={16} /> 1 ligne par réponse (CSV)</button>
            </>
          }
        />
      </Card>
      {alertFor && <ActionModal centerId={alertFor.center_id} visit={alertFor} onClose={() => setAlertFor(null)} />}
    </>
  )
}
