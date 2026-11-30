import { Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { useData } from './data/store'
import { roleOf } from './lib/roles'
import { Card, Empty } from './components/ui'
import RSHome from './pages/RSHome'
import RegionHome from './pages/RegionHome'
import National from './pages/National'
import Centers from './pages/Centers'
import CenterDetail from './pages/CenterDetail'
import NewVisit from './pages/NewVisit'
import Visits from './pages/Visits'
import Actions from './pages/Actions'
import Organisation from './pages/Organisation'
import SettingsPage from './pages/SettingsPage'
import ImportPage from './pages/ImportPage'

function Home() {
  const { me } = useData()
  if (!me) return null
  return <Navigate to={roleOf(me).home(me)} replace />
}

function AdminOnly({ children }: { children: JSX.Element }) {
  const { me } = useData()
  if (!roleOf(me).canAdmin) {
    return (
      <Card>
        <Empty>Cette page est réservée au rôle Administrateur. Changez de profil en haut à droite (mode test, pas de connexion).</Empty>
      </Card>
    )
  }
  return children
}

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/secteur/:id" element={<RSHome />} />
        <Route path="/region/:id" element={<RegionHome />} />
        <Route path="/national" element={<National />} />
        <Route path="/centres" element={<Centers />} />
        <Route path="/centre/:id" element={<CenterDetail />} />
        <Route path="/visite/nouvelle" element={<NewVisit />} />
        <Route path="/visites" element={<Visits />} />
        <Route path="/actions" element={<Actions />} />
        <Route path="/organisation" element={<AdminOnly><Organisation /></AdminOnly>} />
        <Route path="/import" element={<AdminOnly><ImportPage /></AdminOnly>} />
        <Route path="/parametres" element={<AdminOnly><SettingsPage /></AdminOnly>} />
        <Route path="*" element={<Home />} />
      </Routes>
    </Layout>
  )
}
