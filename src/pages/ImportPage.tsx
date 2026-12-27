import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { readSheet } from 'read-excel-file/browser'
import { useData } from '../data/store'
import { Card, PageHeader } from '../components/ui'
import { ImportReport, ParsedBase, ParsedIndicators, buildReport, buildRows, parseBase, parseIndicators } from '../lib/importer'
import { DEFAULT_QUESTIONS } from '../data/seed'
import { fmtMonth, uid } from '../lib/format'
import { DEFAULT_SETTINGS } from '../lib/stats'
import type { Person, Snapshot } from '../lib/types'

async function readRows(file: File) {
  return (await readSheet(file)) as (string | number | boolean | Date | null)[][]
}

export default function ImportPage() {
  const { data, bulkUpsert, replaceAllData, toast, mode } = useData()
  const navigate = useNavigate()
  const [base, setBase] = useState<ParsedBase | null>(null)
  const [ind, setInd] = useState<ParsedIndicators | null>(null)
  const [baseName, setBaseName] = useState('')
  const [indName, setIndName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [wipe, setWipe] = useState(true)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  const report: ImportReport | null = base ? buildReport(base, ind) : null

  const onBase = async (f?: File) => {
    if (!f) return
    setError(null)
    setDone(null)
    try {
      const r = parseBase(await readRows(f))
      if ('error' in r) return setError(`Base Centres : ${r.error}`)
      setBase(r)
      setBaseName(f.name)
    } catch (e: any) {
      setError(`Lecture impossible : ${e?.message ?? e}`)
    }
  }
  const onInd = async (f?: File) => {
    if (!f) return
    setError(null)
    setDone(null)
    try {
      const r = parseIndicators(await readRows(f))
      if ('error' in r) return setError(`Indicateurs : ${r.error}`)
      setInd(r)
      setIndName(f.name)
    } catch (e: any) {
      setError(`Lecture impossible : ${e?.message ?? e}`)
    }
  }

  const run = async () => {
    if (!base) return
    setBusy(true)
    try {
      const rows = buildRows(base, ind, wipe ? undefined : data)
      if (wipe) {
        const admin: Person = data.people.find((p) => p.role === 'ADMIN') ?? {
          id: uid(), name: 'Administrateur (compte test)', email: null, role: 'ADMIN', region_id: null, manager_id: null, sector_name: null, created_at: new Date().toISOString(),
        }
        const snap: Snapshot = {
          regions: rows.regions,
          people: [admin, ...rows.people],
          centers: rows.centers,
          questions: data.questions.length ? data.questions : DEFAULT_QUESTIONS(),
          visits: [],
          actions: [],
          settings: data.settings.length ? data.settings : Object.entries(DEFAULT_SETTINGS).map(([key, value]) => ({ key, value })),
          indicators: rows.indicators,
        }
        await replaceAllData(snap)
      } else {
        await bulkUpsert('regions', rows.regions)
        await bulkUpsert('people', rows.people)
        await bulkUpsert('centers', rows.centers)
        await bulkUpsert('indicators', rows.indicators)
      }
      setDone(`${rows.centers.length} centres et ${rows.indicators.length} lignes d'indicateurs importés.`)
      toast('Import terminé')
    } catch (e: any) {
      setError(`Échec de l'import : ${e?.message ?? e}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title="Import Excel" sub="Chargez la Base Centres et le fichier des indicateurs. Un aperçu s'affiche avant d'écrire quoi que ce soit." back={<Link to="/organisation" className="back">Organisation</Link>} />

      {mode === 'supabase' && (
        <Card>
          <b>Attention : la base est publique (démo sans authentification).</b> N'importez ici aucune donnée réelle : les lignes importées seraient lisibles et modifiables par toute personne connaissant l'adresse du site.
        </Card>
      )}

      <Card title="1. Fichiers">
        <div className="form-row">
          <label className="drop grow">
            <b>Base Centres (.xlsx)</b>
            <span className="muted">Colonnes : Région, Secteur, ID (code centre)</span>
            <input type="file" accept=".xlsx" onChange={(e) => onBase(e.target.files?.[0])} />
            {baseName && <span>Chargé : {baseName}</span>}
          </label>
          <label className="drop grow">
            <b>Indicateurs (.xlsx), facultatif</b>
            <span className="muted">Colonnes : CEN_CODE, Month Year Name, Indicateur 1, 2, 3</span>
            <input type="file" accept=".xlsx" onChange={(e) => onInd(e.target.files?.[0])} />
            {indName && <span>Chargé : {indName}</span>}
          </label>
        </div>
        {error && <ul className="warn-list"><li>{error}</li></ul>}
      </Card>

      {report && (
        <Card title="2. Contrôle avant import">
          <div className="report-grid">
            <div className="rep"><b>{report.centers}</b>centres</div>
            <div className="rep"><b>{report.sectors}</b>secteurs</div>
            <div className="rep"><b>{report.regions}</b>régions</div>
            <div className="rep"><b>{ind ? report.indicatorRows : '-'}</b>lignes d'indicateurs</div>
          </div>
          <ul className="warn-list">
            <li className="info">Un responsable région (« RR NOM-RÉGION ») et un responsable secteur (« RS NOM-SECTEUR ») génériques sont créés pour chaque région et secteur. Renommez-les ensuite dans Organisation.</li>
            {report.baseIgnored > 0 && <li>{report.baseIgnored} ligne(s) ignorée(s) dans la Base Centres (ligne incomplète ou texte parasite, par exemple « Filtres appliqués »).</li>}
            {report.baseDuplicates.length > 0 && <li>Codes en double ignorés : {report.baseDuplicates.join(', ')}.</li>}
            {ind && report.latestMonth && (
              <li className="info">Mois le plus récent du fichier : <b>{fmtMonth(report.latestMonth)}</b>. {report.indicatorCenters} centres de la Base ont des indicateurs.</li>
            )}
            {ind && report.incompleteMonths.map((m) => (
              <li key={m.month}>
                <b>{fmtMonth(m.month)} semble incomplet</b> : {m.keys.map((k) => 'Indicateur ' + k.slice(1)).join(', ')} vide ou à 0 pour au moins 90 % des centres. Si vous affichez strictement le « mois le plus récent », ces indicateurs seront vides pour presque tous. Dans Réglages, la règle « dernier mois exploitable » affiche à la place le dernier mois renseigné.
              </li>
            ))}
            {ind && report.latestEmpty && report.latestEmpty.total > 0 && (
              <>
                {(['i1', 'i2', 'i3'] as const).map((k, n) =>
                  report.latestEmpty![k] > 0 ? (
                    <li key={k}>
                      Indicateur {n + 1} : vide pour <b>{report.latestEmpty![k]} centres sur {report.latestEmpty!.total}</b> en {fmtMonth(report.latestMonth)}. L'app affichera « Non disponible » avec la dernière valeur connue.
                    </li>
                  ) : null,
                )}
              </>
            )}
            {ind && report.staleCenters > 0 && <li>{report.staleCenters} centres n'ont pas de données pour {fmtMonth(report.latestMonth)} : leur dernier mois disponible sera affiché, avec le mois indiqué.</li>}
            {ind && report.negatives > 0 && <li>{report.negatives} ligne(s) contiennent des valeurs négatives (importées telles quelles).</li>}
            {ind && report.orphanCodes.length > 0 && (
              <li>{report.orphanCodes.length} code(s) présents dans les indicateurs mais <b>absents de la Base Centres</b> (non importés) : {report.orphanCodes.map((o) => o.code).join(', ')}.</li>
            )}
            {ind && report.noIndicator.length > 0 && <li>{report.noIndicator.length} centre(s) de la Base sans aucun indicateur : {report.noIndicator.join(', ')}.</li>}
            {ind && report.indicatorIgnored > 0 && <li>{report.indicatorIgnored} ligne(s) d'indicateurs ignorée(s) (code ou mois illisible).</li>}
          </ul>
          <details>
            <summary>Centres par secteur ({report.sectors})</summary>
            <p className="muted">{report.bySector.map((s) => `${s.sector} : ${s.n}`).join(' · ')}</p>
          </details>
        </Card>
      )}

      {report && (
        <Card title="3. Importer">
          <label className="check">
            <input type="checkbox" checked={wipe} onChange={(e) => setWipe(e.target.checked)} />
            Effacer d'abord toutes les données existantes (démo, visites, actions). Le questionnaire et les réglages sont conservés.
          </label>
          {!wipe && <p className="muted">Sans effacement : les centres sont rapprochés par code ; les visites déjà saisies sont conservées, les indicateurs mis à jour.</p>}
          <div className="row-actions" style={{ marginTop: 12 }}>
            <button className="btn btn-primary" disabled={busy} onClick={run}>{busy ? 'Import en cours...' : 'Lancer l\'import'}</button>
            {done && <><b className="muted">{done}</b><button className="btn btn-ghost" onClick={() => navigate('/national')}>Voir la vue nationale</button></>}
          </div>
        </Card>
      )}
    </>
  )
}
