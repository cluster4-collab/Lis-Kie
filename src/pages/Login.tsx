import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { ErrorText, Field, Seg } from '../components/ui'
import { Logo, Wordmark } from '../components/Brand'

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
    <div className="grid min-h-screen place-items-center bg-gradient-to-b from-[#dff2fc] via-sand to-white px-4 py-10">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-7">
        <div className="flex flex-col items-center gap-3 pb-2 text-center">
          <Logo size={112} />
          <Wordmark size="lg" className="mt-2 items-center" />
          <p className="text-sm text-muted">Our 2027 travels and money, together</p>
        </div>
        <h1 className="display text-3xl font-semibold">{mode === 'in' ? 'Welcome back' : 'Create your account'}</h1>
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
