import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { LabDataProvider, useLabData } from './lib/data'
import Layout from './components/Layout'
import AccessGate from './components/AccessGate'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Reports from './pages/Reports'
import ReportDetail from './pages/ReportDetail'
import Overview from './pages/Overview'
import Events from './pages/Events'
import ProfilePage from './pages/Profile'

const NewReport = lazy(() => import('./pages/NewReport'))
const Trends = lazy(() => import('./pages/Trends'))
const Correlations = lazy(() => import('./pages/Correlations'))
const Export = lazy(() => import('./pages/Export'))

export default function App() {
  const { session, ready } = useAuth()
  if (!ready) return <Loading />
  if (!session) return <Login />
  return (
    <LabDataProvider key={session.user.id}>
      <Gate>
        <Routes>
          <Route path="export" element={<Lazy><Export /></Lazy>} />
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="berichte" element={<Reports />} />
            <Route path="neu" element={<Lazy><NewReport /></Lazy>} />
            <Route path="bericht/:id" element={<ReportDetail />} />
            <Route path="uebersicht" element={<Overview />} />
            <Route path="verlauf" element={<Lazy><Trends /></Lazy>} />
            <Route path="zusammenhaenge" element={<Lazy><Correlations /></Lazy>} />
            <Route path="ereignisse" element={<Events />} />
            <Route path="profil" element={<ProfilePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Gate>
    </LabDataProvider>
  )
}

function Gate({ children }: { children: ReactNode }) {
  const { loading, membership } = useLabData()
  if (loading) return <Loading />
  if (!membership.isMember) return <AccessGate />
  return <>{children}</>
}

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>
}

function Loading() {
  return <div className="p-8 text-slate-500">Lade…</div>
}
