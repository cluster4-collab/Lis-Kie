import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { ErrorText, Field } from '../components/ui'

export function SettingsPage() {
  const { me, members, settings, prices, reload } = useData()
  const [name, setName] = useState(me?.display_name ?? '')
  const [homePlace, setHomePlace] = useState(settings.home_place)
  const [homeKey, setHomeKey] = useState(settings.home_price_key ?? 'uk-cotswolds')
  const [everyday, setEveryday] = useState(settings.everyday_budget != null ? String(settings.everyday_budget) : '')
  const [annual, setAnnual] = useState(settings.annual_travel_budget != null ? String(settings.annual_travel_budget) : '')
  const [newEmail, setNewEmail] = useState('')
  const [newName, setNewName] = useState('Lis')
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function saveAll(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const r1 = me && name.trim() && name.trim() !== me.display_name
      ? await supabase.from('members').update({ display_name: name.trim() }).eq('email', me.email) : { error: null }
    const r2 = await supabase.from('settings').update({
      home_place: homePlace.trim() || 'Home', home_price_key: homeKey,
      everyday_budget: everyday ? Number(everyday) : null, annual_travel_budget: annual ? Number(annual) : null,
      updated_at: new Date().toISOString(),
    }).eq('id', 1)
    const err = r1.error ?? r2.error
    if (err) return setError(err.message)
    await reload(); setMsg('Saved.')
  }

  async function addMember(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const { error } = await supabase.from('members').insert({ email: newEmail.trim().toLowerCase(), display_name: newName.trim() || 'Lis' })
    if (error) return setError(error.message)
    setNewEmail(''); await reload(); setMsg(`Added. ${newName} can now create an account with that email.`)
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-3xl font-extrabold">Settings</h1>
      <form onSubmit={saveAll} className="card space-y-4">
        <Field label="Your name in the app"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Home is"><input className="input" value={homePlace} onChange={(e) => setHomePlace(e.target.value)} /></Field>
          <Field label="Price home costs like">
            <select className="input" value={homeKey} onChange={(e) => setHomeKey(e.target.value)}>
              {prices.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </Field>
          <Field label="Everyday budget a month (£)"><input className="input" inputMode="decimal" value={everyday} onChange={(e) => setEveryday(e.target.value.replace(/[^0-9.]/g, ''))} /></Field>
          <Field label="2027 travel budget (£)"><input className="input" inputMode="decimal" value={annual} onChange={(e) => setAnnual(e.target.value.replace(/[^0-9.]/g, ''))} /></Field>
        </div>
        <button className="btn-primary">Save settings</button>
      </form>

      <div className="card space-y-3">
        <h2 className="text-lg font-bold">Who can use the app</h2>
        <ul className="space-y-1 text-sm">{members.map((m) => <li key={m.email}><span className="font-semibold">{m.display_name}</span> · {m.email}</li>)}</ul>
        <form onSubmit={addMember} className="grid grid-cols-[1fr_120px_auto] gap-2">
          <input className="input" type="email" required placeholder="Email address" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
          <input className="input" placeholder="Name" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button className="btn-dark">Add</button>
        </form>
      </div>

      <ErrorText error={error} />
      {msg && <p className="text-sm font-semibold text-teal">{msg}</p>}
      <button className="btn-ghost" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </div>
  )
}
