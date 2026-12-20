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
  const [newPw, setNewPw] = useState('')
  const [myPw, setMyPw] = useState('')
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
    const email = newEmail.trim().toLowerCase()
    if (!members.some((m) => m.email.toLowerCase() === email)) {
      const { error } = await supabase.from('members').insert({ email, display_name: newName.trim() || 'Lis' })
      if (error) return setError(error.message)
    }
    const c = await supabase.functions.invoke('create-account', { body: { email, password: newPw } })
    if (c.error) {
      const j = await (c.error as { context?: Response }).context?.json?.().catch(() => null)
      await reload()
      return setError(j?.error ?? c.error.message)
    }
    setNewEmail(''); setNewPw(''); await reload()
    setMsg(`Done. ${newName} can sign in now with ${email} and the password you chose, then change it here in Settings.`)
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="display text-3xl font-semibold md:text-4xl">Settings</h1>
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
        <form onSubmit={addMember} className="grid gap-2 sm:grid-cols-[1fr_110px_1fr_auto]">
          <input className="input" type="email" required placeholder="Email address" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
          <input className="input" placeholder="Name" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <input className="input" type="text" required minLength={8} placeholder="First password (8+)" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
          <button className="btn-dark">Create login</button>
        </form>
        <p className="text-xs text-muted">This makes a ready-to-use login straight away. No email is sent.</p>
      </div>

      <div className="card space-y-3">
        <h2 className="text-lg font-bold">Change your password</h2>
        <form className="flex gap-2" onSubmit={async (e) => {
          e.preventDefault(); setError(null)
          const { error } = await supabase.auth.updateUser({ password: myPw })
          if (error) setError(error.message); else { setMyPw(''); setMsg('Password changed.') }
        }}>
          <input className="input" type="password" minLength={8} required placeholder="New password" value={myPw} onChange={(e) => setMyPw(e.target.value)} />
          <button className="btn-dark shrink-0">Change</button>
        </form>
      </div>

      <ErrorText error={error} />
      {msg && <p className="text-sm font-semibold text-teal">{msg}</p>}
      <button className="btn-ghost" onClick={() => supabase.auth.signOut()}>Sign out</button>
    </div>
  )
}
