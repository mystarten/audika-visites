import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useData } from '../data/store'
import { CountUp, ScoreCount, Card, Delta, Empty, Icon, Kpi, LevelPill, PageHeader, ScoreBadge, ScoreHelp, StatusPill } from '../components/ui'
import { QuestionBars, TrendChart } from '../components/charts'
import { ActionModal } from '../components/ActionModal'
import { answerLabel, levelOf, mean, normalize, questionAverages, weakPoints } from '../lib/stats'
import { IndicatorTiles } from '../components/IndicatorTiles'
import { fmtMonth, fmtNum } from '../lib/format'
import { fmtDate, fmtDateTime, fmtScore, relDays } from '../lib/format'
import { periodFor } from '../lib/period'
import { roleOf } from '../lib/roles'
import type { Visit } from '../lib/types'

export default function CenterDetail() {
  const { id } = useParams()
  const { me, centersById, peopleById, statsByCenter, questions, settings, now, data, scopeCenters } = useData()
  const navigate = useNavigate()
  const [alertFor, setAlertFor] = useState<Visit | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const center = id ? centersById.get(id) : undefined
  const st = id ? statsByCenter.get(id) : undefined
  if (!center || !st) return <Card><Empty>Centre introuvable.</Empty></Card>

  const role = roleOf(me)
  const rs = center.rs_id ? peopleById.get(center.rs_id) : undefined
  const canVisit = role.canCreateVisit && scopeCenters.some((c) => c.id === center.id)
  const actions = data.actions.filter((a) => a.center_id === center.id).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const chrono = [...st.visits].reverse()
  const points = chrono.slice(-12).map((v) => ({ label: fmtDate(v.visited_at).slice(0, 5), value: v.score, count: 1 }))
  const qavg = questionAverages(st.visits, questions)
  const allAvg = mean(st.visits.map((v) => v.score))
  const per = periodFor(now, settings.cycle_days, settings.cycle_anchor)

  return (
    <>
      <PageHeader
        back={rs ? <Link to={`/secteur/${rs.id}`} className="back"><Icon name="back" size={16} /> {rs.name} · {rs.sector_name}</Link> : undefined}
        title={center.name}
        sub={<>{center.code ? `${center.code} · ` : ''}{center.address ? `${center.address}, ` : ''}{center.city}{center.department ? ` (${center.department})` : ''} · Secteur {rs?.sector_name ?? '-'} · RS : {rs?.name ?? '-'}</>}
        actions={canVisit ? <button className="btn btn-primary" onClick={() => navigate(`/visite/nouvelle?centre=${center.id}`)}><Icon name="plus" size={18} /> Nouvelle visite</button> : undefined}
      />

      <div className="kpis">
        <Kpi icon="trend" label="Dernier score" tone={levelOf(st.lastScore, settings)} value={<><ScoreCount pct={st.lastScore} /><small>/5</small></>} sub={st.last ? relDays(st.last.visited_at, now) : 'Aucune visite'} />
        <Kpi icon="trend" label="Moyenne (période d'analyse)" tone={levelOf(st.avg, settings)} value={<><ScoreCount pct={st.avg} /><small>/5</small></>} sub={<Delta value={st.trend} />} />
        <Kpi icon="trend" label="Moyenne historique" value={<><ScoreCount pct={allAvg} /><small>/5</small></>} sub={`${st.count} visite${st.count > 1 ? 's' : ''}`} />
        <Kpi icon="done" label="Cette période" value={<StatusPill status={st.status} />} sub={<span className="muted">depuis le {fmtDate(per.start)}</span>} />
      </div>

      <Card><IndicatorTiles center={center} /></Card>

      <Card><ScoreHelp /></Card>

      <div className="grid-2">
        <Card title="Évolution des scores"><TrendChart points={points} /></Card>
        <Card title="Moyenne par question"><QuestionBars data={qavg} /></Card>
      </div>

      {actions.length > 0 && (
        <Card title="Actions en cours sur ce centre" right={<Link to="/actions">Tout voir</Link>}>
          <div className="tour">
            {actions.slice(0, 4).map((a) => (
              <div className="tour-item" key={a.id} onClick={() => navigate('/actions')}>
                <div className="tour-main">
                  <b>{a.message.slice(0, 110)}{a.message.length > 110 ? '...' : ''}</b>
                  <span className="muted">Signalé le {fmtDate(a.created_at)} par {peopleById.get(a.created_by)?.name} · échéance {a.due_date ? fmtDate(a.due_date) : '-'}</span>
                </div>
                <span className={`pill ${a.status === 'done' ? 'pill-good' : a.status === 'in_progress' ? 'pill-ok' : 'pill-low'}`}>{a.status === 'done' ? 'Fait' : a.status === 'in_progress' ? 'En cours' : 'À traiter'}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card title={`Historique des visites (${st.visits.length})`}>
        {st.visits.length === 0 && <Empty>Aucune visite enregistrée pour ce centre.</Empty>}
        <div className="visits">
          {st.visits.map((v) => {
            const isOpen = open === v.id
            const weak = weakPoints(v, questions)
            const rsV = peopleById.get(v.rs_id)
            return (
              <div key={v.id} className={`visit ${isOpen ? 'open' : ''}`}>
                <div className="visit-head" onClick={() => setOpen(isOpen ? null : v.id)}>
                  <div>
                    <b>{fmtDateTime(v.visited_at)}</b>
                    <div className="muted">{rsV?.name}{weak.length ? ` · à revoir : ${weak.map((q) => q.label).join(', ')}` : ''}</div>
                  </div>
                  <LevelPill level={levelOf(v.score, settings)} />
                  <ScoreBadge pct={v.score} />
                </div>
                {isOpen && (
                  <div className="visit-body">
                    <div className="answers">
                      {questions.map((q) => {
                        const a = v.answers[q.id]
                        const nrm = normalize(q, a)
                        const bad = nrm != null && nrm <= 0.4
                        return (
                          <div key={q.id} className={`answer ${bad ? 'bad' : ''}`}>
                            <span>{q.label}</span>
                            <b>{answerLabel(q, a)}</b>
                          </div>
                        )
                      })}
                    </div>
                    {v.snapshot?.indicators && (
                      <p className="muted">Indicateurs au moment de la visite ({fmtMonth(v.snapshot.indicators.month)}) : {settings.indicator_labels.map((l) => `${l.label} ${fmtNum(v.snapshot!.indicators![l.key])}`).join(' · ')}</p>
                    )}
                    {v.comment && <p className="comment">« {v.comment} »</p>}
                    {role.canAlert && (
                      <button className="btn btn-ghost" onClick={() => setAlertFor(v)}>
                        <Icon name="flag" size={16} /> Signaler au RS
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </Card>
      {alertFor && <ActionModal centerId={center.id} visit={alertFor} onClose={() => setAlertFor(null)} />}
    </>
  )
}
