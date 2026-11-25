import { useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Avatar, Button, Field, Input, PageHeader, cx } from '../components/ui'
import { useStore } from '../data/store'
import type { Role } from '../domain/types'

const ROLE_COPY: Record<Role, string> = {
  student: 'Raise for your studies. Submit proof to unlock each milestone.',
  donor: 'Back students, sponsor matching pools, follow where your money goes.',
  verifier: 'Review proofs and enrolment documents; approve releases.',
}

function SandboxSignIn() {
  const { data, backend } = useStore()
  const navigate = useNavigate()
  if (!data) return null
  return (
    <>
      <PageHeader eyebrow="Sandbox" title="Pick someone to be">
        This deployment runs on seeded data in your browser — no account needed. Switch any time from the bar at the top.
      </PageHeader>
      <div className="mt-10 grid gap-10 lg:grid-cols-3">
        {(['student', 'donor', 'verifier'] as const).map((role) => (
          <section key={role}>
            <h2 className="text-xl capitalize">{role}s</h2>
            <p className="mt-1 text-sm text-ink-2">{ROLE_COPY[role]}</p>
            <ul className="mt-4 space-y-2">
              {data.profiles
                .filter((p) => p.role === role)
                .map((p) => (
                  <li key={p.id}>
                    <button
                      className="flex w-full items-center gap-3 rounded-lg border border-line bg-surface p-3 text-left hover:border-ink-3"
                      onClick={async () => {
                        await backend.signInAs!(p.id)
                        navigate('/dashboard')
                      }}
                    >
                      <Avatar profile={p} />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{p.displayName}</span>
                        <span className="block truncate text-xs text-ink-3">{p.bio || p.email}</span>
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}

function EmailSignIn() {
  const { run } = useStore()
  const [params] = useSearchParams()
  const [role, setRole] = useState<'student' | 'donor'>(params.get('role') === 'donor' ? 'donor' : 'student')
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [sent, setSent] = useState(false)
  return (
    <>
      <PageHeader eyebrow="Sign in" title="We’ll email you a link">
        No password. New here? Pick what you’re here to do — students who use their college email are verified automatically.
      </PageHeader>
      {sent ? (
        <p className="mt-8 max-w-md rounded-lg border border-line bg-surface p-5 text-sm">
          Check <strong>{email}</strong> for a sign-in link. You can close this tab.
        </p>
      ) : (
        <form
          className="mt-8 max-w-md space-y-5"
          onSubmit={async (e) => {
            e.preventDefault()
            const ok = await run((b) => b.signInWithEmail!(email, { role, displayName: name }))
            if (ok !== undefined) setSent(true)
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            {(['student', 'donor'] as const).map((r) => (
              <button
                type="button"
                key={r}
                onClick={() => setRole(r)}
                className={cx('rounded-lg border p-3 text-left text-sm', role === r ? 'border-ink bg-surface' : 'border-line')}
              >
                <div className="font-medium capitalize">I’m a {r}</div>
                <div className="mt-1 text-xs text-ink-3">{ROLE_COPY[r]}</div>
              </button>
            ))}
          </div>
          <Field label="Name" hint="Only used if this is a new account.">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Email" hint={role === 'student' ? 'Use your college address for the verified badge.' : undefined}>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </Field>
          <Button type="submit" className="w-full">
            Email me a link
          </Button>
        </form>
      )}
    </>
  )
}

export default function SignIn() {
  const { backend, me } = useStore()
  if (me) return <Navigate to="/dashboard" replace />
  return backend.kind === 'sandbox' ? <SandboxSignIn /> : <EmailSignIn />
}
