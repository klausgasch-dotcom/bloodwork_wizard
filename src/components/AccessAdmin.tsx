import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

interface Req { user_id: string; email: string | null; message: string | null; created_at: string }

/** Admin view: pending access requests for Bloodwork Wizard. */
export default function AccessAdmin() {
  const [requests, setRequests] = useState<Req[]>([])
  const [members, setMembers] = useState(0)
  const load = async () => {
    const [{ data: reqs }, { count }] = await Promise.all([
      supabase.from('bw_access_requests').select('user_id,email,message,created_at').order('created_at'),
      supabase.from('bw_members').select('user_id', { count: 'exact', head: true }),
    ])
    setRequests(reqs ?? [])
    setMembers(count ?? 0)
  }
  useEffect(() => { void load() }, [])

  const grant = async (id: string) => { await supabase.rpc('bw_grant_access', { target: id }); await load() }
  const reject = async (id: string) => { await supabase.from('bw_access_requests').delete().eq('user_id', id); await load() }

  return (
    <div className="card">
      <h2 className="mb-1 font-semibold">Zugang verwalten</h2>
      <p className="mb-2 text-sm text-slate-500">
        Die Logins teilt sich Bloodwork Wizard mit anderen Apps desselben Supabase-Projekts. Nutzen kann die App nur, wer freigeschaltet ist ({members} {members === 1 ? 'Mitglied' : 'Mitglieder'}).
      </p>
      {!requests.length && <p className="text-sm text-slate-400">Keine offenen Anfragen.</p>}
      <ul className="divide-y divide-slate-100 text-sm">
        {requests.map((r) => (
          <li key={r.user_id} className="flex flex-wrap items-center gap-2 py-2">
            <div className="flex-1">
              <div className="font-medium">{r.email ?? r.user_id}</div>
              <div className="text-xs text-slate-500">{new Date(r.created_at).toLocaleString('de-DE')}{r.message ? ` · „${r.message}“` : ''}</div>
            </div>
            <button className="btn-primary px-2.5 py-1" onClick={() => grant(r.user_id)}>Freigeben</button>
            <button className="btn-secondary px-2.5 py-1" onClick={() => reject(r.user_id)}>Ablehnen</button>
          </li>
        ))}
      </ul>
    </div>
  )
}
