import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

export default function Login() {
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } })
        if (error) throw error
        // Supabase answers a sign-up for an existing address with a user without identities and sends no mail
        if (data.user && data.user.identities?.length === 0) {
          setMode('login')
          setMsg({ type: 'info', text: 'Für diese E-Mail-Adresse gibt es bereits ein Konto (z. B. aus einer anderen App mit demselben Login). Bitte melden Sie sich mit dem bestehenden Passwort an oder nutzen Sie „Passwort vergessen?“.' })
        } else if (!data.session) {
          setMsg({ type: 'info', text: 'Bitte bestätigen Sie Ihre E-Mail-Adresse über den Link in der Mail. Prüfen Sie auch den Spam-Ordner.' })
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + '/profil' })
        if (error) throw error
        setMsg({ type: 'info', text: 'Link zum Zurücksetzen wurde gesendet.' })
      }
    } catch (err) {
      setMsg({ type: 'error', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-brand-700">
            <span className="inline-block h-3 w-3 rounded-full bg-red-500" /> Bloodwork Wizard
          </h1>
          <p className="mt-1 text-sm text-slate-500">Laborberichte einlesen, vergleichen und im Verlauf verfolgen.</p>
        </div>
        <div>
          <label className="label">E-Mail</label>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </div>
        {mode !== 'reset' && (
          <div>
            <label className="label">Passwort</label>
            <input className="input" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </div>
        )}
        {msg && <p className={`text-sm ${msg.type === 'error' ? 'text-red-600' : 'text-emerald-700'}`}>{msg.text}</p>}
        <button className="btn-primary w-full" disabled={busy}>
          {mode === 'login' ? 'Anmelden' : mode === 'signup' ? 'Registrieren' : 'Link senden'}
        </button>
        <div className="flex justify-between text-sm">
          {mode !== 'login' ? (
            <button type="button" className="text-brand-600" onClick={() => setMode('login')}>Zur Anmeldung</button>
          ) : (
            <button type="button" className="text-brand-600" onClick={() => setMode('signup')}>Konto erstellen</button>
          )}
          {mode === 'login' && (
            <button type="button" className="text-slate-500" onClick={() => setMode('reset')}>Passwort vergessen?</button>
          )}
        </div>
      </form>
    </div>
  )
}
