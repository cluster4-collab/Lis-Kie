import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useData } from '../lib/data'
import { ExpenseForm } from './forms/ExpenseForm'

const NAV = [
  { to: '/', label: 'Overview', icon: '●' },
  { to: '/calendar', label: 'Calendar', icon: '▦' },
  { to: '/trips', label: 'Trips & stays', short: 'Trips', icon: '✈' },
  { to: '/budget', label: 'Budget', icon: '◎' },
  { to: '/money', label: 'Money', icon: '£' },
]

export function Layout() {
  const { me, error } = useData()
  const [adding, setAdding] = useState(false)
  const nav = useNavigate()
  return (
    <div className="min-h-screen pb-24 md:pb-10">
      <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3 md:px-8">
          <button onClick={() => nav('/')} className="flex items-center gap-2 font-extrabold text-rose">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-rose text-xs text-white">L&K</span>
            <span className="hidden sm:inline">Lis &amp; Kie 2027</span>
          </button>
          <nav className="hidden flex-1 gap-1 md:flex">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === '/'}
                className={({ isActive }) => `rounded-full px-3.5 py-2 text-sm font-semibold ${isActive ? 'bg-grey-tint text-ink' : 'text-muted hover:text-ink'}`}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <button className="btn-primary" onClick={() => setAdding(true)}>+ Spend</button>
            <NavLink to="/settings" className="grid h-9 w-9 place-items-center rounded-full border border-line text-sm font-bold" title="Settings">
              {me?.display_name?.[0] ?? '?'}
            </NavLink>
          </div>
        </div>
      </header>
      {error && <p className="mx-auto mt-4 max-w-6xl rounded-xl bg-rose-tint px-4 py-2 text-sm text-rose-dark">Could not load everything: {error}</p>}
      <main className="mx-auto max-w-6xl overflow-x-clip px-4 py-6 md:px-8 md:py-8">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'}
            className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${isActive ? 'text-rose' : 'text-muted'}`}>
            <span className="text-lg leading-none">{n.icon}</span>
            {n.short ?? n.label}
          </NavLink>
        ))}
      </nav>
      {adding && <ExpenseForm onClose={() => setAdding(false)} />}
    </div>
  )
}
