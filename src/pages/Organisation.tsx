import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../data/store'
import { Card, Modal, PageHeader } from '../components/ui'
import { Col, DataTable } from '../components/DataTable'
import { ROLES } from '../lib/roles'
import { uid } from '../lib/format'
import type { Center, Person } from '../lib/types'

export default function Organisation() {
  const { data, peopleById, regionsById, saveCenter, savePerson, saveRegion, toast } = useData()
  const [tab, setTab] = useState<'centers' | 'people' | 'regions'>('centers')
  const [modal, setModal] = useState<'center' | 'person' | 'region' | null>(null)
  const rsList = data.people.filter((p) => p.role === 'RS').sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  const rrList = data.people.filter((p) => p.role === 'RR')

  const centerCols: Col<Center>[] = [
    { id: 'code', header: 'Code', value: (c) => c.code, render: (c) => <b>{c.code ?? '-'}</b> },
    { id: 'name', header: 'Nom', value: (c) => c.name },
    { id: 'city', header: 'Ville', value: (c) => c.city },
    { id: 'dep', header: 'Dép.', value: (c) => c.department, filter: 'select' },
    { id: 'region', header: 'Région', value: (c) => regionsById.get(peopleById.get(c.rs_id ?? '')?.region_id ?? '')?.name ?? '', filter: 'select' },
    {
      id: 'rs',
      header: 'Responsable secteur',
      value: (c) => peopleById.get(c.rs_id ?? '')?.name ?? '',
      filter: 'select',
      render: (c) => (
        <select value={c.rs_id ?? ''} onClick={(e) => e.stopPropagation()} onChange={(e) => { saveCenter({ ...c, rs_id: e.target.value || null }); toast('Centre réaffecté') }}>
          <option value="">Non affecté</option>
          {rsList.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.sector_name}</option>)}
        </select>
      ),
    },
    { id: 'active', header: 'Actif', value: (c) => (c.active ? 'Oui' : 'Non'), filter: 'select', render: (c) => <input type="checkbox" checked={c.active} onChange={(e) => saveCenter({ ...c, active: e.target.checked })} aria-label="Actif" /> },
  ]

  const personCols: Col<Person>[] = [
    { id: 'name', header: 'Nom', value: (p) => p.name, render: (p) => <b>{p.name}</b> },
    { id: 'role', header: 'Rôle', value: (p) => ROLES[p.role]?.label ?? p.role, filter: 'select' },
    { id: 'region', header: 'Région', value: (p) => regionsById.get(p.region_id ?? '')?.name ?? '', filter: 'select' },
    { id: 'sector', header: 'Secteur', value: (p) => p.sector_name },
    { id: 'manager', header: 'Manager', value: (p) => peopleById.get(p.manager_id ?? '')?.name ?? '' },
    { id: 'email', header: 'E-mail', value: (p) => p.email },
  ]

  return (
    <>
      <PageHeader
        title="Organisation"
        sub="Centres, personnes et régions. Les modifications sont visibles immédiatement par tous."
        actions={
          <>
            <div className="seg">
              <button className={tab === 'centers' ? 'on' : ''} onClick={() => setTab('centers')}>Centres ({data.centers.length})</button>
              <button className={tab === 'people' ? 'on' : ''} onClick={() => setTab('people')}>Personnes ({data.people.length})</button>
              <button className={tab === 'regions' ? 'on' : ''} onClick={() => setTab('regions')}>Régions ({data.regions.length})</button>
            </div>
            <Link to="/import" className="btn btn-ghost">Importer Excel</Link>
            <button className="btn btn-primary" onClick={() => setModal(tab === 'centers' ? 'center' : tab === 'people' ? 'person' : 'region')}>Ajouter</button>
          </>
        }
      />
      <Card className="flush">
        {tab === 'centers' && <DataTable rows={data.centers} columns={centerCols} rowKey={(c) => c.id} exportName="organisation-centres" />}
        {tab === 'people' && <DataTable rows={data.people} columns={personCols} rowKey={(p) => p.id} exportName="organisation-personnes" />}
        {tab === 'regions' && (
          <DataTable
            rows={data.regions}
            rowKey={(r) => r.id}
            exportName="regions"
            columns={[
              { id: 'name', header: 'Région', value: (r) => r.name, render: (r) => <b>{r.name}</b> },
              { id: 'rr', header: 'Responsable région', value: (r) => rrList.find((p) => p.region_id === r.id)?.name ?? '' },
              { id: 'rs', header: 'Secteurs', value: (r) => data.people.filter((p) => p.role === 'RS' && p.region_id === r.id).length, align: 'right' },
            ]}
          />
        )}
      </Card>

      {modal === 'center' && <CenterModal onClose={() => setModal(null)} />}
      {modal === 'person' && <PersonModal onClose={() => setModal(null)} />}
      {modal === 'region' && <RegionModal onClose={() => setModal(null)} onSave={(name) => saveRegion({ id: uid(), name })} />}
    </>
  )
}

function CenterModal({ onClose }: { onClose: () => void }) {
  const { data, saveCenter, toast } = useData()
  const [f, setF] = useState({ code: '', name: '', city: '', department: '', address: '', rs_id: '' })
  const ok = (f.name.trim() || f.code.trim()) && true
  return (
    <Modal title="Ajouter un centre" onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Annuler</button><button className="btn btn-primary" disabled={!ok} onClick={async () => { await saveCenter({ id: uid(), code: f.code.trim() || null, name: f.name.trim() || f.code.trim(), city: f.city.trim(), department: f.department.trim(), address: f.address.trim() || null, rs_id: f.rs_id || null, active: true, created_at: new Date().toISOString() }); toast('Centre ajouté'); onClose() }}>Ajouter</button></>}>
      <div className="form-row">
        <label className="field"><span>Code centre</span><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="C0595" /></label>
        <label className="field grow"><span>Nom (facultatif)</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Audika Lyon Part-Dieu" /></label>
      </div>
      <div className="form-row">
        <label className="field grow"><span>Ville (facultatif)</span><input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></label>
        <label className="field"><span>Département</span><input value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} placeholder="69" /></label>
      </div>
      <label className="field"><span>Adresse</span><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
      <label className="field"><span>Responsable secteur</span>
        <select value={f.rs_id} onChange={(e) => setF({ ...f, rs_id: e.target.value })}>
          <option value="">Non affecté</option>
          {data.people.filter((p) => p.role === 'RS').map((p) => <option key={p.id} value={p.id}>{p.name} · {p.sector_name}</option>)}
        </select>
      </label>
    </Modal>
  )
}

function PersonModal({ onClose }: { onClose: () => void }) {
  const { data, savePerson, toast } = useData()
  const [f, setF] = useState({ name: '', role: 'RS', region_id: data.regions[0]?.id ?? '', sector_name: '', email: '' })
  const mgr = data.people.find((p) => p.role === 'RR' && p.region_id === f.region_id)
  const ok = f.name.trim()
  return (
    <Modal title="Ajouter une personne" onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Annuler</button><button className="btn btn-primary" disabled={!ok} onClick={async () => { await savePerson({ id: uid(), name: f.name.trim(), email: f.email.trim() || null, role: f.role, region_id: f.role === 'ADMIN' ? null : f.region_id || null, manager_id: f.role === 'RS' ? mgr?.id ?? null : null, sector_name: f.sector_name.trim() || null, created_at: new Date().toISOString() }); toast('Personne ajoutée'); onClose() }}>Ajouter</button></>}>
      <label className="field"><span>Nom</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <div className="form-row">
        <label className="field grow"><span>Rôle</span>
          <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
            {Object.values(ROLES).map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
        </label>
        <label className="field grow"><span>Région</span>
          <select value={f.region_id} onChange={(e) => setF({ ...f, region_id: e.target.value })} disabled={f.role === 'ADMIN'}>
            {data.regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
      </div>
      {f.role === 'RS' && <label className="field"><span>Nom du secteur</span><input value={f.sector_name} onChange={(e) => setF({ ...f, sector_name: e.target.value })} placeholder="Rhône" /></label>}
      <label className="field"><span>E-mail (facultatif, servira à la future connexion)</span><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
    </Modal>
  )
}

function RegionModal({ onClose, onSave }: { onClose: () => void; onSave: (name: string) => Promise<void> }) {
  const [name, setName] = useState('')
  return (
    <Modal title="Ajouter une région" onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Annuler</button><button className="btn btn-primary" disabled={!name.trim()} onClick={async () => { await onSave(name.trim()); onClose() }}>Ajouter</button></>}>
      <label className="field"><span>Nom de la région</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
    </Modal>
  )
}
