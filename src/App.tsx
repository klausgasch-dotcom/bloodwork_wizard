import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './lib/auth'
import { LabDataProvider } from './lib/data'
import Layout from './components/Layout'
import Login from './pages/Login'
import Reports from './pages/Reports'
const NewReport = lazy(() => import('./pages/NewReport'))
import ReportDetail from './pages/ReportDetail'
import Overview from './pages/Overview'
const Trends = lazy(() => import('./pages/Trends'))
const Correlations = lazy(() => import('./pages/Correlations'))
import ProfilePage from './pages/Profile'

export default function App() {
  const { session, ready } = useAuth()
  if (!ready) return <div className="p-8 text-slate-500">Lade…</div>
  if (!session) return <Login />
  return (
    <LabDataProvider key={session.user.id}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Reports />} />
          <Route path="neu" element={<Suspense fallback={<Loading />}><NewReport /></Suspense>} />
          <Route path="bericht/:id" element={<ReportDetail />} />
          <Route path="uebersicht" element={<Overview />} />
          <Route path="verlauf" element={<Suspense fallback={<Loading />}><Trends /></Suspense>} />
          <Route path="zusammenhaenge" element={<Suspense fallback={<Loading />}><Correlations /></Suspense>} />
          <Route path="profil" element={<ProfilePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </LabDataProvider>
  )
}

function Loading() {
  return <div className="text-slate-500">Lade…</div>
}
