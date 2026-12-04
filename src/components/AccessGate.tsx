import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLabData } from '../lib/data'

/** Shown to logged-in users of the shared auth pool who are not (yet) Bloodwork members. */
export default function AccessGate() {
  const { session } = useAuth()
  const { membership, reload } = useLabData()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const request = async () => {
    setBusy(true); setError(null)
    const { error } = await supabase.from('bw_access_requests').insert({ email: session?.user.email, message: message || null })
    setBusy(false)
    if (error) setError(error.message); else await reload()
  }
  const withdraw = async () => {
    await supabase.from('bw_access_requests').delete().eq('user_id', session!.user.id)
    await reload()
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-md space-y-4">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-brand-700">
          <img src="/favicon.svg" alt="" className="h-6 w-6" /> Bloodwork Wizard
        </h1>
        {membership.requested ? (
          <>
            <p className="text-slate-600">Ihre Anfrage ist eingegangen. Sobald sie freigegeben ist, können Sie die App nutzen.</p>
            <div className="flex gap-2">
              <button className="btn-secondary" onClick={() => reload()}>Erneut prüfen</button>
              <button className="btn-secondary" onClick={withdraw}>Anfrage zurückziehen</button>
            </div>
          </>
        ) : (
          <>
            <p className="text-slate-600">
              Sie sind als <b>{session?.user.email}</b> angemeldet, haben aber noch keinen Zugang zu dieser App.
            </p>
            <textarea className="input" rows={2} placeholder="Nachricht an den Administrator (optional)" value={message} onChange={(e) => setMessage(e.target.value)} />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button className="btn-primary" disabled={busy} onClick={request}>Zugang anfragen</button>
          </>
        )}
        <button className="text-sm text-slate-500 hover:text-slate-800" onClick={() => supabase.auth.signOut()}>Abmelden</button>
      </div>
    </div>
  )
}
