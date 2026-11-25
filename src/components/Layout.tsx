import { LogOut, Menu, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../data/store'
import { Avatar, ButtonLink, cx } from './ui'

const NAV = [
  { to: '/explore', label: 'Explore' },
  { to: '/pools', label: 'Matching pools' },
  { to: '/ledger', label: 'Public ledger' },
  { to: '/how-it-works', label: 'How it works' },
]

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 font-serif text-xl tracking-tight">
      <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="7" className="fill-ink" />
        <rect x="6" y="19" width="5" height="7" rx="1" className="fill-money" style={{ filter: 'brightness(1.5)' }} />
        <rect x="13.5" y="13" width="5" height="13" rx="1" className="fill-money" style={{ filter: 'brightness(1.5)' }} />
        <rect x="21" y="7" width="5" height="19" rx="1" fill="none" className="stroke-money" strokeWidth="1.6" style={{ filter: 'brightness(1.5)' }} />
      </svg>
      FundMeUp
    </Link>
  )
}

function SandboxBar() {
  const { backend, data, me, run } = useStore()
  const navigate = useNavigate()
  if (backend.kind !== 'sandbox' || !data) return null
  const groups = (['student', 'donor', 'verifier'] as const).map((role) => ({
    role,
    people: data.profiles.filter((p) => p.role === role),
  }))
  return (
    <div className="border-b border-line bg-surface text-xs text-ink-2">
      <div className="mx-auto flex max-w-page flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
        <span className="font-medium text-ink">Sandbox</span>
        <span className="hidden md:inline">Everything runs in your browser on seeded data. Try any role:</span>
        <label className="flex items-center gap-2">
          <span className="md:hidden">View as</span>
          <select
            className="h-7 rounded border border-line-2 bg-paper px-2 text-xs text-ink"
            value={me?.id ?? ''}
            onChange={async (e) => {
              const id = e.target.value
              if (id) await backend.signInAs!(id)
              else await backend.signOut()
              if (id) navigate('/dashboard')
            }}
          >
            <option value="">Signed out</option>
            {groups.map((g) => (
              <optgroup key={g.role} label={g.role === 'verifier' ? 'Verifiers' : `${g.role[0].toUpperCase()}${g.role.slice(1)}s`}>
                {g.people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <button
          className="ml-auto underline decoration-line-2 underline-offset-2 hover:text-ink"
          onClick={() => {
            if (confirm('Reset the sandbox to its seeded state? Your changes in this browser will be lost.'))
              void run((b) => b.reset!(), 'Sandbox reset')
          }}
        >
          Reset data
        </button>
      </div>
    </div>
  )
}

export function Layout({ children }: { children: ReactNode }) {
  const { me, backend, toasts } = useStore()
  const [open, setOpen] = useState(false)
  const location = useLocation()
  useEffect(() => {
    setOpen(false)
    window.scrollTo(0, 0)
  }, [location.pathname])

  const navLink = ({ isActive }: { isActive: boolean }) =>
    cx('text-sm transition-colors', isActive ? 'text-ink' : 'text-ink-2 hover:text-ink')

  return (
    <div className="flex min-h-screen flex-col">
      <SandboxBar />
      <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-page items-center gap-8 px-4 sm:px-6">
          <Logo />
          <nav className="hidden items-center gap-6 lg:flex">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} className={navLink}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto hidden items-center gap-3 lg:flex">
            {me?.role !== 'donor' && me?.role !== 'verifier' && (
              <ButtonLink to="/start" variant="secondary">
                Start a campaign
              </ButtonLink>
            )}
            {me ? (
              <>
                <Link to="/dashboard" className="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-line/50">
                  <Avatar profile={me} size={28} />
                  <span>Dashboard</span>
                </Link>
                {backend.kind === 'supabase' && (
                  <button aria-label="Sign out" className="p-2 text-ink-3 hover:text-ink" onClick={() => backend.signOut()}>
                    <LogOut size={16} />
                  </button>
                )}
              </>
            ) : (
              <ButtonLink to="/signin">Sign in</ButtonLink>
            )}
          </div>
          <button className="ml-auto p-2 lg:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
        {open && (
          <nav className="border-t border-line px-4 py-4 lg:hidden">
            <div className="flex flex-col gap-3">
              {NAV.map((n) => (
                <NavLink key={n.to} to={n.to} className={navLink}>
                  {n.label}
                </NavLink>
              ))}
              <NavLink to="/start" className={navLink}>
                Start a campaign
              </NavLink>
              <NavLink to={me ? '/dashboard' : '/signin'} className={navLink}>
                {me ? 'Dashboard' : 'Sign in'}
              </NavLink>
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-page flex-1 px-4 pb-24 sm:px-6">{children}</main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-page flex-col gap-4 px-4 py-10 text-sm text-ink-3 sm:flex-row sm:items-center sm:px-6">
          <Logo />
          <span>Education funding that unlocks with progress.</span>
          <div className="flex gap-5 sm:ml-auto">
            <Link to="/how-it-works" className="hover:text-ink">How it works</Link>
            <Link to="/ledger" className="hover:text-ink">Ledger</Link>
            <a href="https://github.com/JoanathanPS/FundMeUp" className="hover:text-ink">Source</a>
          </div>
        </div>
      </footer>

      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cx(
              'pointer-events-auto max-w-md rounded-md px-4 py-2.5 text-sm shadow-lg',
              t.tone === 'ok' ? 'bg-ink text-paper' : 'bg-danger text-white',
            )}
          >
            {t.text}
          </div>
        ))}
      </div>
    </div>
  )
}
