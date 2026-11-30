import { useState } from 'react'
import { useData } from '../data/store'
import { Card, Icon, PageHeader } from '../components/ui'
import { uid } from '../lib/format'
import type { ChoiceOption, Question, QuestionType } from '../lib/types'
import type { IndicatorLabel } from '../lib/stats'
import { adapter } from '../data'

const TYPE_LABEL: Record<QuestionType, string> = {
  scale5: 'Note de 1 à 5',
  scale10: 'Note de 1 à 10',
  boolean: 'Oui / Non',
  choice: 'Choix dans une liste',
}

function QuestionRow({ q, first, last, onMove }: { q: Question; first: boolean; last: boolean; onMove: (dir: -1 | 1) => void }) {
  const { saveQuestion, deleteQuestion, toast } = useData()
  const [d, setD] = useState(q)
  const dirty = JSON.stringify(d) !== JSON.stringify(q)
  const setType = (t: QuestionType) =>
    setD({
      ...d,
      type: t,
      options: t === 'choice' ? (d.options?.length ? d.options : [{ key: uid().slice(0, 8), label: 'Oui', score: 100 }, { key: uid().slice(0, 8), label: 'Non', score: 0 }]) : null,
    })
  const setOpt = (i: number, patch: Partial<ChoiceOption>) =>
    setD({ ...d, options: (d.options ?? []).map((o, k) => (k === i ? { ...o, ...patch } : o)) })

  return (
    <div className={`qrow ${q.active ? '' : 'off'}`}>
      <div className="qrow-main">
        <label className="field"><span>Question</span><input value={d.label} onChange={(e) => setD({ ...d, label: e.target.value })} /></label>
        <label className="field"><span>Aide pour le RS (facultatif)</span><input value={d.help ?? ''} onChange={(e) => setD({ ...d, help: e.target.value || null })} /></label>
      </div>
      {d.type === 'choice' && (
        <div className="opts">
          <div className="muted opts-title">Réponses possibles et points (0 à 100) comptés dans le score</div>
          {(d.options ?? []).map((o, i) => (
            <div className="opt-row" key={o.key}>
              <input value={o.label} onChange={(e) => setOpt(i, { label: e.target.value })} aria-label="Libellé de la réponse" />
              <input className="opt-score" type="number" min={0} max={100} value={o.score} onChange={(e) => setOpt(i, { score: Math.max(0, Math.min(100, Number(e.target.value))) })} aria-label="Points" />
              <button className="icon-btn" disabled={(d.options?.length ?? 0) <= 2} onClick={() => setD({ ...d, options: (d.options ?? []).filter((_, k) => k !== i) })} aria-label="Retirer"><Icon name="x" size={16} /></button>
            </div>
          ))}
          <button className="btn btn-link" onClick={() => setD({ ...d, options: [...(d.options ?? []), { key: uid().slice(0, 8), label: 'Nouvelle réponse', score: 50 }] })}>+ Ajouter une réponse</button>
        </div>
      )}
      <div className="qrow-opts">
        <label className="field"><span>Type</span>
          <select value={d.type} onChange={(e) => setType(e.target.value as QuestionType)}>
            {(Object.keys(TYPE_LABEL) as QuestionType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
        </label>
        <label className="field"><span>Poids (0 = hors score)</span><input type="number" min={0} step={0.5} value={d.weight} onChange={(e) => setD({ ...d, weight: Number(e.target.value) })} /></label>
        <label className="check"><input type="checkbox" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} /> Active</label>
        <div className="qrow-btns">
          <button className="icon-btn" disabled={first} onClick={() => onMove(-1)} aria-label="Monter">▲</button>
          <button className="icon-btn" disabled={last} onClick={() => onMove(1)} aria-label="Descendre">▼</button>
          {dirty && <button className="btn btn-primary sm" onClick={() => { saveQuestion(d); toast('Question enregistrée') }}>Enregistrer</button>}
          <button className="btn btn-link danger" onClick={() => { if (confirm("Supprimer cette question ? Préférez la désactiver pour garder l'historique.")) deleteQuestion(q.id) }}>Supprimer</button>
        </div>
      </div>
    </div>
  )
}

export default function SettingsPage() {
  const { settings, saveSetting, allQuestions, saveQuestion, resetDemo, replaceAllData, toast, mode, live, data } = useData()
  const [cycle, setCycle] = useState(String(settings.cycle_days))
  const [anchor, setAnchor] = useState(settings.cycle_anchor)
  const [good, setGood] = useState(String(settings.good_pct / 20))
  const [warn, setWarn] = useState(String(settings.warn_pct / 20))
  const [labels, setLabels] = useState<IndicatorLabel[]>(settings.indicator_labels)

  const num = (s: string) => Number(s.replace(',', '.'))
  const saveCycle = async () => {
    const n = Math.round(num(cycle))
    if (!(n >= 1 && n <= 365)) return toast('Cycle invalide (1 à 365 jours)', 'err')
    await saveSetting('cycle_days', n)
    await saveSetting('cycle_anchor', anchor)
    toast('Cycle de visite enregistré')
  }
  const saveThresholds = async () => {
    const g = num(good), w = num(warn)
    if (!(w > 0 && g <= 5 && w < g)) return toast('Seuils invalides : 0 < seuil critique < seuil bon <= 5', 'err')
    await saveSetting('good_pct', Math.round(g * 20))
    await saveSetting('warn_pct', Math.round(w * 20))
    toast('Seuils enregistrés')
  }
  const saveLabels = async () => {
    await saveSetting('indicator_labels', labels.map((l) => ({ ...l, label: l.label.trim() || l.key.toUpperCase() })))
    toast('Libellés des indicateurs enregistrés')
  }
  const move = async (i: number, dir: -1 | 1) => {
    const a = allQuestions[i]
    const b = allQuestions[i + dir]
    if (!a || !b) return
    await saveQuestion({ ...a, position: b.position })
    await saveQuestion({ ...b, position: a.position })
  }
  const add = () =>
    saveQuestion({ id: uid(), label: 'Nouvelle question', help: null, type: 'scale5', options: null, weight: 1, position: (allQuestions[allQuestions.length - 1]?.position ?? 0) + 1, active: true })

  return (
    <>
      <PageHeader title="Réglages" sub="Questionnaire, indicateurs, seuils, cycle de visite et données" />

      <Card title="Questionnaire de visite" right={<button className="btn btn-primary sm" onClick={add}><Icon name="plus" size={16} /> Ajouter une question</button>}>
        <p className="muted" style={{ marginTop: 0 }}>Quatre types de réponse : note 1-5, note 1-10, oui/non, choix dans une liste. Un changement s'applique aux nouvelles visites ; les scores déjà enregistrés ne sont pas recalculés. Pour sortir une question du score global sans la retirer du questionnaire, mettre son poids à 0.</p>
        {allQuestions.map((q, i) => (
          <QuestionRow key={q.id + JSON.stringify(q)} q={q} first={i === 0} last={i === allQuestions.length - 1} onMove={(d) => move(i, d)} />
        ))}
      </Card>

      <Card title="Indicateurs affichés au RS">
        <p className="muted" style={{ marginTop: 0 }}>Noms et unités des 3 indicateurs du fichier (affichés avant le questionnaire).</p>
        <div className="seg" style={{ marginBottom: 14 }} role="group" aria-label="Mois affiché">
          <button className={settings.indicator_month_rule === 'strict' ? 'on' : ''} onClick={() => saveSetting('indicator_month_rule', 'strict')}>Mois le plus récent (strict)</button>
          <button className={settings.indicator_month_rule === 'last_complete' ? 'on' : ''} onClick={() => saveSetting('indicator_month_rule', 'last_complete')}>Dernier mois exploitable</button>
        </div>
        <p className="muted">Strict : le mois le plus récent du centre, « non disponible » si l'indicateur est vide. Dernier mois exploitable : ignore les mois incomplets (indicateur à 0 ou vide pour au moins 90 % des centres) et affiche le dernier mois renseigné.</p>
        <div className="form-row">
          {labels.map((l, i) => (
            <div key={l.key} className="form-row" style={{ gap: 8 }}>
              <label className="field"><span>{l.key.toUpperCase()} : nom</span><input value={l.label} onChange={(e) => setLabels(labels.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))} /></label>
              <label className="field" style={{ width: 90 }}><span>Unité</span><input value={l.unit} placeholder="€, %..." onChange={(e) => setLabels(labels.map((x, k) => (k === i ? { ...x, unit: e.target.value } : x)))} /></label>
            </div>
          ))}
          <button className="btn btn-primary" onClick={saveLabels}>Enregistrer</button>
        </div>
      </Card>

      <Card title="Cycle de visite">
        <p className="muted" style={{ marginTop: 0 }}>Un centre est « fait » s'il a été visité pendant la période en cours. Par défaut : 1 visite par centre et par semaine (7 jours, périodes alignées sur le lundi).</p>
        <div className="form-row">
          <label className="field"><span>Durée d'une période (jours)</span><input inputMode="numeric" value={cycle} onChange={(e) => setCycle(e.target.value)} /></label>
          <label className="field"><span>Début de la première période</span><input type="date" value={anchor} onChange={(e) => setAnchor(e.target.value)} /></label>
          <button className="btn btn-primary" onClick={saveCycle}>Enregistrer</button>
        </div>
      </Card>

      <Card title="Seuils d'alerte (score sur 5)">
        <div className="form-row">
          <label className="field"><span>Bon à partir de</span><input inputMode="decimal" value={good} onChange={(e) => setGood(e.target.value)} /></label>
          <label className="field"><span>Critique en dessous de</span><input inputMode="decimal" value={warn} onChange={(e) => setWarn(e.target.value)} /></label>
          <button className="btn btn-primary" onClick={saveThresholds}>Enregistrer</button>
        </div>
      </Card>

      <Card title="Données">
        <p className="muted" style={{ marginTop: 0 }}>
          Stockage : <b>{mode === 'supabase' ? `Supabase (${live ? 'temps réel actif' : 'connexion...'})` : 'navigateur (mode local, non partagé)'}</b> · {data.centers.length} centres · {data.visits.length} visites · {data.indicators.length} lignes d'indicateurs
        </p>
        <div className="row-actions">
          <a className="btn btn-ghost" href="#/import">Importer les fichiers Excel</a>
          <button className="btn btn-ghost danger" onClick={async () => { if (confirm("Supprimer toutes les visites et actions (celles de démo et celles que vous avez saisies) ? Les centres, personnes et indicateurs sont conservés.\n\nCette action est irréversible.")) { await replaceAllData({ ...data, visits: [], actions: [] }); toast('Visites et actions supprimées') } }}>
            Repartir sans visites (garder centres et indicateurs)
          </button>
          <button className="btn btn-ghost danger" onClick={() => { if (confirm(`Effacer TOUTES les données ${adapter.mode === 'supabase' ? 'de la base partagée ' : ''}(centres, visites, actions, indicateurs) et les remplacer par la démo fictive ?\n\nCette action est irréversible.`)) resetDemo() }}>
            Réinitialiser avec les données de démo
          </button>
        </div>
      </Card>
    </>
  )
}
