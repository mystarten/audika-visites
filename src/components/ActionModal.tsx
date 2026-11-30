import { useState } from 'react'
import { Modal } from './ui'
import { useData } from '../data/store'
import { fmtDate, fmtScore, uid } from '../lib/format'
import { addDays } from '../lib/period'
import { weakPoints, answerLabel } from '../lib/stats'
import type { Visit } from '../lib/types'

/** Signalement d'un score bas par un RR (ou admin) vers le RS du centre. */
export function ActionModal({ centerId, visit, onClose }: { centerId: string; visit?: Visit | null; onClose: () => void }) {
  const { me, centersById, peopleById, questions, saveAction, toast, now } = useData()
  const center = centersById.get(centerId)
  const rs = center?.rs_id ? peopleById.get(center.rs_id) : undefined
  const weak = visit ? weakPoints(visit, questions) : []
  const initial = visit
    ? `Score de ${fmtScore(visit.score)}/5 lors de la visite du ${fmtDate(visit.visited_at)}.` +
      (weak.length ? ` Points faibles : ${weak.map((q) => `${q.label} (${answerLabel(q, visit.answers[q.id])})`).join(', ')}.` : '') +
      " Merci de mettre en place un plan d'action et de me confirmer."
    : ''
  const [message, setMessage] = useState(initial)
  const [due, setDue] = useState(addDays(now, 14).toISOString().slice(0, 10))
  const [busy, setBusy] = useState(false)

  if (!center || !rs || !me) return null

  const submit = async () => {
    if (!message.trim()) return
    setBusy(true)
    const ts = new Date().toISOString()
    try {
      await saveAction({
        id: uid(),
        visit_id: visit?.id ?? null,
        center_id: center.id,
        created_by: me.id,
        assigned_to: rs.id,
        message: message.trim(),
        status: 'open',
        due_date: due || null,
        rs_response: null,
        created_at: ts,
        updated_at: ts,
        resolved_at: null,
      })
      toast(`Signalement envoyé à ${rs.name}`)
      onClose()
    } catch {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Signaler au responsable secteur"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" onClick={submit} disabled={busy || !message.trim()}>Envoyer le signalement</button>
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0 }}>
        <b>{center.name}</b> · destinataire : <b>{rs.name}</b>
      </p>
      <label className="field">
        <span>Message</span>
        <textarea rows={6} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Ce qui doit être corrigé..." />
      </label>
      <label className="field">
        <span>Échéance souhaitée</span>
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
      </label>
    </Modal>
  )
}
