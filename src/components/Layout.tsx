import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { CalendarDays, Compass, Globe2, Home, Menu, PiggyBank, Plus, Wallet } from 'lucide-react'
import { useData } from '../lib/data'
import { ExpenseForm } from './forms/ExpenseForm'
import { Logo, Wordmark } from './Brand'

const NAV = [
  { to: '/', label: 'Overview', icon: Home },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/trips', label: 'Trips & stays', short: 'Trips', icon: Compass },
  { to: '/budget', label: 'Budget', icon: PiggyBank },
  { to: '/money', label: 'Money', icon: Wallet },
  { to: '/days', label: 'Days in country', short: 'Days', icon: Globe2 },
]

export function Layout() {
  const { me, error } = useData()
  const [adding, setAdding] = useState(false)
  const nav = useNavigate()
  return (
    <div className="min-h-screen pb-24 lg:pb-12">
      <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 md:px-10 md:py-4">
          <button onClick={() => nav('/')} className="flex items-center gap-3" aria-label="Home">
            <Logo size={52} className="hidden sm:block" />
            <Logo size={44} className="sm:hidden" />
            <Wordmark />
          </button>
          <nav className="mx-auto hidden items-end gap-1 lg:flex">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === '/'}
                className={({ isActive }) => `group flex flex-col items-center gap-1 px-3 pt-1 text-sm xl:px-4 font-semibold transition ${isActive ? 'text-ink' : 'text-muted hover:text-ink'}`}>
                {({ isActive }) => (<>
                  <n.icon size={22} strokeWidth={isActive ? 2.2 : 1.7} className={isActive ? 'text-rose' : ''} />
                  <span>{n.label}</span>
                  <span className={`mt-1 h-[3px] w-full rounded-full transition ${isActive ? 'bg-ink' : 'bg-transparent group-hover:bg-line'}`} />
                </>)}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 lg:ml-0">
            <button className="btn-primary px-4" onClick={() => setAdding(true)}><Plus size={16} strokeWidth={2.5} /> <span className="hidden sm:inline">Add spend</span><span className="sm:hidden">Spend</span></button>
            <NavLink to="/settings" title="Settings"
              className="flex items-center gap-2 rounded-full border border-[#dddddd] py-1.5 pl-3 pr-1.5 transition hover:shadow-md">
              <Menu size={16} />
              <span className="grid h-7 w-7 place-items-center rounded-full bg-ink text-xs font-bold text-white">{me?.display_name?.[0] ?? '?'}</span>
            </NavLink>
          </div>
        </div>
      </header>
      {error && <p className="mx-auto mt-4 max-w-7xl rounded-2xl bg-rose-tint px-4 py-2 text-sm text-rose-dark">Could not load everything: {error}</p>}
      <main className="mx-auto max-w-7xl overflow-x-clip px-4 py-6 md:px-10 md:py-10">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'}
            className={({ isActive }) => `flex flex-col items-center gap-1 py-2.5 text-[10px] font-semibold ${isActive ? 'text-rose' : 'text-muted'}`}>
            {({ isActive }) => (<><n.icon size={22} strokeWidth={isActive ? 2.2 : 1.6} />{n.short ?? n.label}</>)}
          </NavLink>
        ))}
      </nav>
      {adding && <ExpenseForm onClose={() => setAdding(false)} />}
    </div>
  )
}
