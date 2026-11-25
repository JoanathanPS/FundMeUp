import { Link } from 'react-router-dom'
import { ButtonLink, PageHeader, Pill } from '../components/ui'
import { useData, useStore } from '../data/store'
import { summarizePool } from '../domain/escrow'
import { inr } from '../lib/format'

export function ratioLabel(r: number) {
  if (r === 1) return '1:1'
  if (r < 1) return `₹${r.toFixed(2).replace(/\.?0+$/, '')} per ₹1`
  return `${r}×`
}

export default function Pools() {
  const ds = useData()
  const { me } = useStore()
  return (
    <>
      <PageHeader eyebrow="Matching pools" title="Make every gift go further">
        A sponsor — an alumni group, a company, one generous person — puts money in a pool with simple rules: which fields, which
        states, how much per rupee, and a cap per student. Every qualifying gift is matched automatically, on the ledger.
      </PageHeader>
      {(!me || me.role === 'donor') && (
        <div className="mt-6">
          <ButtonLink to={me ? '/pools/new' : '/signin?role=donor'} variant="secondary">
            Sponsor a pool
          </ButtonLink>
        </div>
      )}
      <ul className="mt-8 grid gap-5 md:grid-cols-2">
        {ds.pools.map((p) => {
          const s = summarizePool(ds, p.id)
          const sponsor = ds.profiles.find((x) => x.id === p.sponsorId)
          return (
            <li key={p.id}>
              <Link to={`/pools/${p.id}`} className="block h-full rounded-lg border border-line bg-surface p-6 hover:border-ink-3">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="font-serif text-2xl">{p.name}</div>
                  <div className="tabular font-mono text-sm text-review">{ratioLabel(p.ratio)}</div>
                </div>
                <div className="mt-1 text-sm text-ink-3">by {sponsor?.displayName}</div>
                <p className="mt-3 text-sm text-ink-2">{p.description}</p>
                <div className="mt-5 h-2 overflow-hidden rounded bg-line">
                  <div className="h-full bg-review" style={{ width: `${(s.spent / s.budget) * 100}%` }} />
                </div>
                <div className="mt-2 flex justify-between text-sm">
                  <span className="tabular">{inr(s.spent)} matched</span>
                  <span className="tabular text-ink-3">{inr(s.available)} left of {inr(s.budget)}</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {(p.fields.length ? p.fields : ['Any field']).map((f) => (
                    <Pill key={f}>{f}</Pill>
                  ))}
                  {(p.states.length ? p.states : ['All India']).map((f) => (
                    <Pill key={f}>{f}</Pill>
                  ))}
                  <Pill>Cap {inr(p.capPerCampaign)} / student</Pill>
                </div>
              </Link>
            </li>
          )
        })}
      </ul>
    </>
  )
}
