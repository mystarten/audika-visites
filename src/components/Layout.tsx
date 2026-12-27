import { ReactNode, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useData } from '../data/store'
import { NavItem, ROLES, roleOf } from '../lib/roles'
import { Icon } from './ui'
import { adapter } from '../data'
import { APP_VERSION } from '../lib/version'

const logo = `${import.meta.env.BASE_URL}logo.webp`

function TabLink({ n, pending }: { n: NavItem; pending: number }) {
  return (
    <NavLink to={n.to} className={({ isActive }) => `tab ${isActive ? 'on' : ''}`}>
      <span className="tab-ic">
        <Icon name={n.icon} size={21} />
        {n.icon === 'bell' && pending > 0 && <b className="badge">{pending}</b>}
      </span>
      <span>{n.label}</span>
    </NavLink>
  )
}

export function Layout({ children }: { children: ReactNode }) {
  const { me, setMeId, data, mode, live, loading, error, toasts, scopeActions, resetDemo } = useData()
  const navigate = useNavigate()
  const loc = useLocation()
  const [bannerOff, setBannerOff] = useState(false)
  const role = roleOf(me)
  const nav = me ? role.nav(me) : []
  const fab = role.canCreateVisit && !role.canAdmin

  const pending = me
    ? scopeActions.filter((a) => a.status !== 'done' && (role.scope === 'self' ? a.assigned_to === me.id : true)).length
    : 0

  const groups = [...Object.values(ROLES)].sort((a, b) => b.level - a.level)

  const Persona = (
    <select
      className="persona"
      value={me?.id ?? ''}
      onChange={(e) => {
        setMeId(e.target.value)
        navigate('/')
      }}
      aria-label="Voir l'application en tant que"
      title="Mode test : pas de connexion, choisissez le profil à simuler"
    >
      {groups.map((g) => {
        const list = data.people.filter((p) => p.role === g.key)
        if (!list.length) return null
        return (
          <optgroup key={g.key} label={g.label}>
            {list.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.sector_name && !p.name.includes(p.sector_name) ? ` · ${p.sector_name}` : ''}
              </option>
            ))}
          </optgroup>
        )
      })}
    </select>
  )

  const body = (() => {
    if (loading) return <div className="center-msg"><div className="spinner" />Chargement...</div>
    if (error)
      return (
        <div className="center-msg">
          <h2>Impossible de charger les données</h2>
          <p className="muted">{error}</p>
          <p className="muted">Si vous utilisez Supabase : avez-vous exécuté <code>supabase/schema.sql</code> ?</p>
        </div>
      )
    if (!me)
      return (
        <div className="center-msg">
          <h2>Base de données vide</h2>
          <p className="muted">Aucune donnée pour le moment. Vous pouvez charger l'organisation de démonstration (5 régions, 25 secteurs, 500 centres fictifs et un historique de visites).</p>
          <button className="btn btn-primary" onClick={resetDemo}>Charger les données de démo</button>
        </div>
      )
    return children
  })()

  return (
    <div className="shell">
      <header className="top">
        <img className="logo" src={logo} alt="Audika" onClick={() => navigate('/')} />
        <span className="app-name">Visites centres</span>
        <div className="grow" />
        <span className={`live ${live ? 'on' : ''}`} title={live ? 'Connecté : les données se mettent à jour en direct' : mode === 'local' ? 'Mode local : données stockées dans ce navigateur' : 'Connexion temps réel en cours...'}>
          <i /> <span className="hide-m">{live ? 'En direct' : mode === 'local' ? 'Mode local' : 'Connexion...'}</span>
        </span>
        {me && Persona}
      </header>

      {mode === 'supabase' && (
        <div className="banner warn">
          <span>
            <b>Base de démonstration partagée et PUBLIQUE</b>
            <span className="hide-m"> : sans authentification, accessible à toute personne qui connaît l'adresse. Données fictives uniquement.</span>
          </span>
        </div>
      )}
      {mode === 'local' && !bannerOff && (
        <div className="banner">
          <span>
            <b>Mode local</b><span className="hide-m"> : les données restent dans ce navigateur et ne sont pas partagées. Branchez Supabase pour un usage multi-utilisateurs en direct (voir README).</span><span className="show-m"> : données non partagées</span>
          </span>
          <button className="icon-btn sm" onClick={() => setBannerOff(true)} aria-label="Masquer"><Icon name="x" size={14} /></button>
        </div>
      )}

      <div className="frame">
        {me && (
          <nav className="side" aria-label="Navigation">
            {role.canCreateVisit && (
              <button className="btn btn-primary block" onClick={() => navigate('/visite/nouvelle')}>
                <Icon name="plus" size={18} /> Nouvelle visite
              </button>
            )}
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => `nav-item ${isActive ? 'on' : ''}`}>
                <Icon name={n.icon} size={18} /> {n.label}
                {n.icon === 'bell' && pending > 0 && <b className="badge">{pending}</b>}
              </NavLink>
            ))}
            <div className="grow" />
            <div className="side-foot muted">
              {role.label}
              <br />
              {adapter.mode === 'supabase' ? 'Base Supabase' : 'Stockage navigateur'}
            </div>
          </nav>
        )}
        <main className="main"><div key={loc.pathname} className="page">{body}</div></main>
      </div>

      {me && (
        <nav className="tabbar" aria-label="Navigation mobile">
          {(fab ? nav.slice(0, 2) : nav).map((n) => (
            <TabLink key={n.to} n={n} pending={pending} />
          ))}
          {fab && (
            <button className="tab fab" onClick={() => navigate('/visite/nouvelle')} aria-label="Nouvelle visite">
              <span className="fab-btn"><Icon name="plus" size={26} /></span>
              <span>Visite</span>
            </button>
          )}
          {fab && nav.slice(2, 5).map((n) => <TabLink key={n.to} n={n} pending={pending} />)}
        </nav>
      )}

      <span className="app-version" title="Version de l'application">{APP_VERSION}</span>

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>{t.msg}</div>
        ))}
      </div>
    </div>
  )
}
