import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../data/store'
import { Card, Empty, PageHeader, ScoreBadge } from '../components/ui'
import { fmtDate, relDays, todayISO } from '../lib/format'
import { roleOf } from '../lib/roles'
import type { ActionItem, ActionStatus } from '../lib/types'

const LABEL: Record<ActionStatus, string> = { open: 'À traiter', in_progress: 'En cours', done: 'Terminé' }
const PILL: Record<ActionStatus, string> = { open: 'pill-low', in_progress: 'pill-ok', done: 'pill-good' }

function ActionCard({ a }: { a: ActionItem }) {
  const { centersById, peopleById, data, saveAction, toast, now } = useData()
  const [resp, setResp] = useState(a.rs_response ?? '')
  const [due, setDue] = useState(a.due_date ?? '')
  const center = centersById.get(a.center_id)
  const visit = a.visit_id ? data.visits.find((v) => v.id === a.visit_id) : undefined
  const late = a.status !== 'done' && !!a.due_date && a.due_date < todayISO()
  const dirty = resp !== (a.rs_response ?? '') || due !== (a.due_date ?? '')

  const update = async (patch: Partial<ActionItem>) => {
    const ts = new Date().toISOString()
    const next: ActionItem = {
      ...a,
      rs_response: resp.trim() || null,
      due_date: due || null,
      ...patch,
      updated_at: ts,
    }
    next.resolved_at = next.status === 'done' ? (a.resolved_at ?? ts) : null
    try {
      await saveAction(next)
      toast('Action mise à jour')
    } catch {
      /* toast déjà affiché */
    }
  }

  return (
    <div className={`action ${late ? 'late' : ''}`}>
      <div className="action-head">
        <div>
          <Link to={`/centre/${a.center_id}`}><b>{center?.name ?? 'Centre'}</b></Link>
          <div className="muted">
            Signalé par {peopleById.get(a.created_by)?.name} {relDays(a.created_at, now)} · pour {peopleById.get(a.assigned_to)?.name}
          </div>
        </div>
        {visit && <ScoreBadge pct={visit.score} size="sm" />}
        <span className={`pill ${PILL[a.status]}`}>{LABEL[a.status]}</span>
      </div>
      <p className="action-msg">{a.message}</p>
      <div className="form-row">
        <label className="field grow">
          <span>Action mise en place (réponse du RS)</span>
          <textarea rows={2} value={resp} onChange={(e) => setResp(e.target.value)} placeholder="Décrivez les actions mises en place..." />
        </label>
        <label className="field">
          <span>Échéance{late ? ' (dépassée)' : ''}</span>
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </label>
      </div>
      <div className="row-actions">
        {dirty && <button className="btn btn-primary sm" onClick={() => update({})}>Enregistrer</button>}
        {a.status === 'open' && <button className="btn btn-ghost sm" onClick={() => update({ status: 'in_progress' })}>Démarrer</button>}
        {a.status !== 'done' && <button className="btn btn-ghost sm" onClick={() => update({ status: 'done' })}>Marquer comme fait</button>}
        {a.status === 'done' && <button className="btn btn-ghost sm" onClick={() => update({ status: 'open' })}>Rouvrir</button>}
        {a.resolved_at && <span className="muted">Terminé le {fmtDate(a.resolved_at)}</span>}
      </div>
    </div>
  )
}

export default function Actions() {
  const { me, scopeActions } = useData()
  const [tab, setTab] = useState<'todo' | 'done' | 'all'>('todo')
  const role = roleOf(me)

  const mine = useMemo(
    () => scopeActions.filter((a) => (role.scope === 'self' ? a.assigned_to === me?.id : true)).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [scopeActions, role.scope, me],
  )
  const todo = mine.filter((a) => a.status !== 'done')
  const done = mine.filter((a) => a.status === 'done')
  const list = tab === 'todo' ? todo : tab === 'done' ? done : mine
  const late = todo.filter((a) => a.due_date && a.due_date < todayISO()).length

  return (
    <>
      <PageHeader
        title="Actions"
        sub={role.scope === 'self' ? 'Signalements reçus de votre responsable région' : 'Signalements envoyés aux responsables secteur et suivi des actions'}
        actions={
          <div className="seg">
            <button className={tab === 'todo' ? 'on' : ''} onClick={() => setTab('todo')}>Non terminées ({todo.length}{late ? `, ${late} en retard` : ''})</button>
            <button className={tab === 'done' ? 'on' : ''} onClick={() => setTab('done')}>Terminées ({done.length})</button>
            <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>Toutes</button>
          </div>
        }
      />
      {list.length === 0 && <Card><Empty>{tab === 'todo' ? 'Aucune action en cours.' : 'Rien à afficher.'} {role.canAlert && "Pour signaler un score bas, ouvrez une visite depuis « Visites » ou la page région."}</Empty></Card>}
      <div className="stack">
        {list.slice(0, 80).map((a) => <ActionCard key={a.id + a.updated_at} a={a} />)}
      </div>
    </>
  )
}
