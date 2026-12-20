import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { ErrorText, Field, Seg } from '../components/ui'

export function Login() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null); setInfo(null)
    if (mode === 'up') {
      const c = await supabase.functions.invoke('create-account', { body: { email, password } })
      if (c.error) {
        const msg = await (c.error as { context?: Response }).context?.json?.().catch(() => null)
        setBusy(false)
        return setError(msg?.error ?? c.error.message)
      }
    }
    const r = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (r.error) return setError(r.error.message)
  }

  return (
    <div className="grid min-h-screen place-items-center bg-rose-tint/40 px-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4">
        <div className="flex items-center gap-2 font-extrabold text-rose">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-rose text-xs text-white">L&K</span>
          Lis &amp; Kie 2027
        </div>
        <h1 className="text-2xl font-extrabold">{mode === 'in' ? 'Welcome back' : 'Create your account'}</h1>
        <Seg value={mode} onChange={setMode} options={[{ value: 'in', label: 'Sign in' }, { value: 'up', label: 'New account' }]} />
        <Field label="Email"><input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><input className="input" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <ErrorText error={error} />
        {info && <p className="rounded-xl bg-teal-tint px-3 py-2 text-sm text-teal">{info}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'One moment…' : mode === 'in' ? 'Sign in' : 'Create account'}</button>
        {mode === 'in' && (
          <button type="button" className="w-full text-center text-xs text-muted underline" onClick={async () => {
            if (!email) return setError('Enter your email first.')
            const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
            if (error) setError(error.message); else setInfo('Password reset email sent.')
          }}>Forgot password?</button>
        )}
      </form>
    </div>
  )
}
