import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useLabData } from '../lib/data'
import { useAuth } from '../lib/auth'
import AccessAdmin from '../components/AccessAdmin'

export default function ProfilePage() {
  const { profile, reload, aliases, byCode, membership } = useLabData()
  const { session } = useAuth()
  const [form, setForm] = useState({
    display_name: profile?.display_name ?? '', sex: profile?.sex ?? '', birth_date: profile?.birth_date ?? '',
  })
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState<string | null>(null)

  const save = async () => {
    const { error } = await supabase.from('profiles').upsert({
      id: session!.user.id, display_name: form.display_name || null, sex: form.sex || null, birth_date: form.birth_date || null,
    })
    setMsg(error ? error.message : 'Profil gespeichert.')
    await reload()
  }
  const changePw = async () => {
    const { error } = await supabase.auth.updateUser({ password: pw })
    setMsg(error ? error.message : 'Passwort geändert.')
    setPw('')
  }
  const removeAlias = async (alias: string, unit: string) => {
    await supabase.from('user_analyte_aliases').delete().match({ alias, unit })
    await reload()
  }

  return (
    <div className="max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Profil</h1>
      {msg && <div className="card border-emerald-200 bg-emerald-50 text-sm text-emerald-800">{msg}</div>}
      <div className="card space-y-3">
        <p className="text-sm text-slate-500">Geschlecht und Geburtsdatum werden für Standard-Referenzbereiche und die berechnete eGFR verwendet.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label">Name</label>
            <input className="input" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
          </div>
          <div>
            <label className="label">Geschlecht</label>
            <select className="input" value={form.sex} onChange={(e) => setForm({ ...form, sex: e.target.value })}>
              <option value="">–</option><option value="f">weiblich</option><option value="m">männlich</option>
            </select>
          </div>
          <div>
            <label className="label">Geburtsdatum</label>
            <input type="date" className="input" value={form.birth_date} onChange={(e) => setForm({ ...form, birth_date: e.target.value })} />
          </div>
        </div>
        <button className="btn-primary" onClick={save}>Speichern</button>
      </div>
      <div className="card space-y-3">
        <h2 className="font-semibold">Passwort ändern</h2>
        <div className="flex gap-2">
          <input type="password" className="input" minLength={8} placeholder="Neues Passwort (min. 8 Zeichen)" value={pw} onChange={(e) => setPw(e.target.value)} />
          <button className="btn-secondary" disabled={pw.length < 8} onClick={changePw}>Ändern</button>
        </div>
      </div>
      <div className="card">
        <h2 className="mb-2 font-semibold">Gelernte Zuordnungen</h2>
        {!aliases.length && <p className="text-sm text-slate-400">Noch keine. Wenn Sie in der Prüfmaske einen Wert manuell zuordnen, merkt sich die App das hier.</p>}
        <ul className="divide-y divide-slate-100 text-sm">
          {aliases.map((a) => (
            <li key={a.alias + a.unit} className="flex items-center justify-between py-1.5">
              <span>„{a.alias}“{a.unit && <span className="text-slate-400"> [{a.unit}]</span>} → {byCode.get(a.analyte_code)?.name ?? a.analyte_code}</span>
              <button className="text-slate-400 hover:text-red-600" onClick={() => removeAlias(a.alias, a.unit)}>✕</button>
            </li>
          ))}
        </ul>
      </div>
      {membership.isAdmin && <AccessAdmin />}
    </div>
  )
}
