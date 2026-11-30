import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useData } from '../data/store'
import { Card, Empty, Icon, LevelPill, PageHeader, ScoreBadge, ScoreHelp } from '../components/ui'
import { IndicatorTiles } from '../components/IndicatorTiles'
import { computeScore, levelOf, weakPoints } from '../lib/stats'
import { snapshotOf } from '../lib/indicators'
import { fmtDate, todayISO, uid } from '../lib/format'
import { roleOf } from '../lib/roles'
import type { AnswerValue, Question, Visit } from '../lib/types'

const LABELS5 = ['Insuffisant', 'Moyen', 'Correct', 'Bien', 'Excellent']

function QuestionInput({ q, value, onChange }: { q: Question; value: AnswerValue | undefined; onChange: (v: AnswerValue) => void }) {
  if (q.type === 'scale5')
    return (
      <div className="scale">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} className={`scale-btn ${value === n ? 'on' : ''}`} onClick={() => onChange(n)} aria-pressed={value === n}>
            <b>{n}</b>
            <small>{LABELS5[n - 1]}</small>
          </button>
        ))}
      </div>
    )
  if (q.type === 'scale10')
    return (
      <div className="scale scale-10">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button key={n} className={`scale-btn ${value === n ? 'on' : ''}`} onClick={() => onChange(n)} aria-pressed={value === n}>
            <b>{n}</b>
          </button>
        ))}
      </div>
    )
  if (q.type === 'boolean')
    return (
      <div className="yn">
        <button className={`yn-btn yes ${value === 1 ? 'on' : ''}`} onClick={() => onChange(1)} aria-pressed={value === 1}>Oui</button>
        <button className={`yn-btn no ${value === 0 ? 'on' : ''}`} onClick={() => onChange(0)} aria-pressed={value === 0}>Non</button>
      </div>
    )
  const opts = q.options ?? []
  return (
    <div className="choices">
      {opts.map((o, i) => {
        const tone = o.score >= 80 ? 'yes' : o.score <= 20 ? 'no' : 'mid'
        return (
          <button key={o.key} className={`choice-btn ${tone} ${value === o.key ? 'on' : ''}`} onClick={() => onChange(o.key)} aria-pressed={value === o.key} data-i={i}>
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export default function NewVisit() {
  const [sp] = useSearchParams()
  const navigate = useNavigate()
  const { me, scopeCenters, statsByCenter, centersById, peopleById, regionsById, questions, settings, saveVisit, toast, indicatorsFor } = useData()
  const initialCenter = sp.get('centre') ?? ''
  const [centerId, setCenterId] = useState(initialCenter)
  const [sector, setSector] = useState(() => {
    const c = initialCenter ? centersById.get(initialCenter) : undefined
    return c?.rs_id ? (peopleById.get(c.rs_id)?.sector_name ?? '') : ''
  })
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({})
  const [comment, setComment] = useState('')
  const [date, setDate] = useState(todayISO())
  const [saved, setSaved] = useState<Visit | null>(null)
  const [busy, setBusy] = useState(false)
  const role = roleOf(me)

  const sectorOf = (c: { rs_id: string | null }) => (c.rs_id ? (peopleById.get(c.rs_id)?.sector_name ?? '') : '')
  const sectors = useMemo(() => [...new Set(scopeCenters.map(sectorOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')), [scopeCenters, peopleById])
  const needSector = sectors.length > 1

  const options = useMemo(() => {
    const rank = (id: string) => {
      const s = statsByCenter.get(id)
      return s?.status === 'late' ? 0 : s?.status === 'todo' ? 1 : 2
    }
    return scopeCenters
      .filter((c) => !needSector || (sector && sectorOf(c) === sector))
      .sort((a, b) => rank(a.id) - rank(b.id) || (a.code ?? a.name).localeCompare(b.code ?? b.name, 'fr', { numeric: true }))
  }, [scopeCenters, statsByCenter, sector, needSector, peopleById])

  if (!role.canCreateVisit) {
    return <Card><Empty>Seuls les responsables secteur, responsables région et l'administrateur peuvent enregistrer une visite. Changez de profil en haut à droite.</Empty></Card>
  }

  const center = centerId ? centersById.get(centerId) : undefined
  const complete = questions.every((q) => answers[q.id] != null)
  const score = complete ? computeScore(answers, questions) : null
  const label = (c: { code: string | null; name: string }) => (c.code && c.code !== c.name ? `${c.name} (${c.code})` : c.name)

  if (saved) {
    const c = centersById.get(saved.center_id)
    const weak = weakPoints(saved, questions)
    const next = options.find((o) => o.id !== saved.center_id && !statsByCenter.get(o.id)?.doneNow)
    return (
      <>
        <PageHeader title="Visite enregistrée" sub={`${c ? label(c) : ''} · ${fmtDate(saved.visited_at)}`} />
        <Card>
          <div className="done-box">
            <div className="done-ic"><Icon name="check" size={32} /></div>
            <ScoreBadge pct={saved.score} size="lg" />
            <LevelPill level={levelOf(saved.score, settings)} />
            {weak.length > 0 && <p className="muted">À revoir : {weak.map((q) => q.label).join(', ')}</p>}
            <div className="row-actions">
              {next && <button className="btn btn-primary" onClick={() => { setSaved(null); setAnswers({}); setComment(''); setCenterId(next.id); window.scrollTo(0, 0) }}>Centre suivant : {label(next)}</button>}
              <button className="btn btn-ghost" onClick={() => navigate(role.home(me!))}>Retour à l'accueil</button>
            </div>
          </div>
        </Card>
      </>
    )
  }

  const submit = async () => {
    if (!center || !center.rs_id || !complete || score == null || !me) return
    setBusy(true)
    const isToday = date === todayISO()
    const at = isToday ? new Date() : new Date(`${date}T12:00:00`)
    const rs = peopleById.get(center.rs_id)
    const v: Visit = {
      id: uid(),
      center_id: center.id,
      rs_id: center.rs_id,
      visited_by: me.id,
      visited_at: at.toISOString(),
      answers,
      snapshot: {
        center_code: center.code,
        sector: rs?.sector_name ?? null,
        region: regionsById.get(rs?.region_id ?? '')?.name ?? null,
        indicators: snapshotOf(indicatorsFor(center)),
      },
      score,
      comment: comment.trim() || null,
      created_at: new Date().toISOString(),
    }
    try {
      await saveVisit(v)
      toast('Visite enregistrée')
      setSaved(v)
      window.scrollTo(0, 0)
    } catch {
      /* toast déjà affiché */
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        back={<Link to={role.home(me!)} className="back"><Icon name="back" size={16} /> Retour</Link>}
        title="Nouvelle visite"
        sub={center ? `${label(center)} · secteur ${sectorOf(center) || '-'}` : 'Choisissez le centre visité'}
      />

      <Card>
        <div className="form-row">
          {needSector && (
            <label className="field grow">
              <span>Secteur</span>
              <select value={sector} onChange={(e) => { setSector(e.target.value); setCenterId(''); setAnswers({}) }}>
                <option value="">Sélectionner...</option>
                {sectors.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          )}
          <label className="field grow">
            <span>Centre visité</span>
            <select value={centerId} disabled={needSector && !sector} onChange={(e) => { setCenterId(e.target.value); setAnswers({}) }}>
              <option value="">{needSector && !sector ? "Choisissez d'abord un secteur" : 'Sélectionner...'}</option>
              {options.map((c) => {
                const s = statsByCenter.get(c.id)
                return (
                  <option key={c.id} value={c.id}>
                    {label(c)}{s?.status === 'late' ? ' - en retard' : s?.status === 'todo' ? ' - à visiter' : ' - fait'}
                  </option>
                )
              })}
            </select>
          </label>
          <label className="field">
            <span>Date de visite</span>
            <input type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value || todayISO())} />
          </label>
        </div>
      </Card>

      {center && (
        <>
          <Card><IndicatorTiles center={center} /></Card>

          {questions.map((q, i) => (
            <Card key={q.id} className="q-card">
              <div className="q-title"><span className="q-num">{i + 1}</span>{q.label}</div>
              {q.help && <div className="muted q-help">{q.help}</div>}
              <QuestionInput q={q} value={answers[q.id]} onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))} />
            </Card>
          ))}

          <Card>
            <ScoreHelp />
          </Card>

          <Card>
            <label className="field">
              <span>Commentaire (facultatif)</span>
              <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Observations, points à suivre..." />
            </label>
          </Card>

          <div className="submit-bar">
            <div className="submit-score">
              {score != null ? <><ScoreBadge pct={score} /> <LevelPill level={levelOf(score, settings)} /></> : <span className="muted">{Object.keys(answers).length} / {questions.length} questions</span>}
            </div>
            <button className="btn btn-primary" disabled={!complete || busy} onClick={submit}>Valider la visite</button>
          </div>
        </>
      )}
    </>
  )
}
