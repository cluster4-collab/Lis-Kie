import { useEffect, useState } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { DataProvider, useData } from './lib/data'
import { Layout } from './components/Layout'
import { Login } from './pages/Login'
import { Overview } from './pages/Overview'
import { Calendar } from './pages/Calendar'
import { Trips } from './pages/Trips'
import { Budget } from './pages/Budget'
import { Money } from './pages/Money'
import { SettingsPage } from './pages/Settings'
import { Days } from './pages/Days'
import { Import } from './pages/Import'

function NewPassword() {
  const [pw, setPw] = useState('')
  const [done, setDone] = useState(false)
  return (
    <div className="grid min-h-screen place-items-center px-4">
      <form className="card w-full max-w-sm space-y-3" onSubmit={async (e) => { e.preventDefault(); const { error } = await supabase.auth.updateUser({ password: pw }); if (!error) setDone(true) }}>
        <h1 className="text-xl font-extrabold">Choose a new password</h1>
        <input className="input" type="password" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} />
        <button className="btn-primary w-full">Save password</button>
        {done && <a href="/" className="block text-center text-sm font-semibold text-rose underline">Done, open the app</a>}
      </form>
    </div>
  )
}

function Gate() {
  const { me, loading, session } = useData()
  if (loading) return <div className="grid min-h-screen place-items-center text-muted">Loading…</div>
  if (!me)
    return (
      <div className="grid min-h-screen place-items-center px-4">
        <div className="card max-w-sm space-y-3 text-center">
          <h1 className="text-xl font-extrabold">Almost there</h1>
          <p className="text-sm text-muted">{session.user.email} isn't on the list yet. Ask Lis or Kie to add this email in Settings → Who can use the app.</p>
          <button className="btn-ghost" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </div>
    )
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Overview />} />
        <Route path="calendar" element={<Calendar />} />
        <Route path="trips" element={<Trips />} />
        <Route path="budget" element={<Budget />} />
        <Route path="money" element={<Money />} />
        <Route path="days" element={<Days />} />
        <Route path="import" element={<Import />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Overview />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [recovering, setRecovering] = useState(false)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      setSession(s)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  if (session === undefined) return null
  if (recovering && session) return <NewPassword />
  if (!session) return <Login />
  return (
    <BrowserRouter>
      <DataProvider session={session} key={session.user.id}>
        <Gate />
      </DataProvider>
    </BrowserRouter>
  )
}
