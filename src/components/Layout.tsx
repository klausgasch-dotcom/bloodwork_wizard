import { NavLink, Outlet } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useLabData } from '../lib/data'
import YearFilter from './YearFilter'

const links = [
  { to: '/', label: 'Start', end: true },
  { to: '/berichte', label: 'Berichte' },
  { to: '/uebersicht', label: 'Übersicht' },
  { to: '/verlauf', label: 'Verläufe' },
  { to: '/zusammenhaenge', label: 'Zusammenhänge' },
  { to: '/ereignisse', label: 'Ereignisse' },
  { to: '/profil', label: 'Profil' },
]

export default function Layout() {
  const { loading, error } = useLabData()
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <NavLink to="/" className="mr-auto flex items-center gap-2 font-semibold text-brand-700 md:mr-0">
            <img src="/favicon.svg" alt="" className="h-6 w-6" />
            Bloodwork Wizard
          </NavLink>
          <nav className="order-last -mx-1 flex w-full gap-1 overflow-x-auto text-sm md:order-none md:mx-0 md:w-auto md:flex-1">
            {links.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) =>
                  `whitespace-nowrap rounded-md px-3 py-1.5 ${isActive ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-600 hover:bg-slate-100'}`
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
          {!loading && <YearFilter />}
          <NavLink to="/neu" className="btn-primary">+ Bericht einlesen</NavLink>
          <button className="text-sm text-slate-500 hover:text-slate-800" onClick={() => supabase.auth.signOut()}>
            Abmelden
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        {error && <div className="card mb-4 border-red-200 bg-red-50 text-red-700">Fehler beim Laden: {error}</div>}
        {loading ? <div className="text-slate-500">Lade Daten…</div> : <Outlet />}
      </main>
      <footer className="mx-auto max-w-7xl px-4 pb-8 text-xs text-slate-400">
        Keine medizinische Beratung. Referenzbereiche sind labor- und methodenabhängig; maßgeblich ist der Befund Ihres Labors.
      </footer>
    </div>
  )
}
