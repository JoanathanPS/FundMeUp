import { useParams } from 'react-router-dom'
import { CampaignCard } from '../components/CampaignCard'
import { Empty, PageHeader, Pill, Section, Stat } from '../components/ui'
import { useData } from '../data/store'
import { summarize, summarizePool } from '../domain/escrow'
import { poolCovers } from '../domain/matching'
import { formatDate, inr } from '../lib/format'
import NotFound from './NotFound'
import { ratioLabel } from './Pools'

export default function PoolPage() {
  const { id } = useParams()
  const ds = useData()
  const pool = ds.pools.find((p) => p.id === id)
  if (!pool) return <NotFound />
  const s = summarizePool(ds, pool.id)
  const sponsor = ds.profiles.find((p) => p.id === pool.sponsorId)
  const eligible = ds.campaigns.filter((c) => c.status === 'active' && poolCovers(pool, c))
  const matches = ds.donations.filter((d) => d.poolId === pool.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return (
    <>
      <PageHeader eyebrow={`Matching pool · ${ratioLabel(pool.ratio)}`} title={pool.name}>
        {pool.description}
        <div className="mt-2 text-sm text-ink-3">
          Sponsored by {sponsor?.displayName} since {formatDate(pool.createdAt)}
        </div>
      </PageHeader>
      <div className="mt-8 grid grid-cols-2 gap-6 rounded-lg border border-line bg-surface p-6 sm:grid-cols-4">
        <Stat label="Budget" value={inr(s.budget)} />
        <Stat label="Matched so far" value={inr(s.spent)} tone="review" />
        <Stat label="Available" value={inr(s.available)} />
        <Stat label="Students matched" value={s.campaignsMatched} />
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
        <Pill>Adds {ratioLabel(pool.ratio)} to each gift</Pill>
        <Pill>Up to {inr(pool.capPerCampaign)} per student</Pill>
        {(pool.fields.length ? pool.fields : ['Any field']).map((f) => (
          <Pill key={f}>{f}</Pill>
        ))}
        {(pool.states.length ? pool.states : ['All India']).map((f) => (
          <Pill key={f}>{f}</Pill>
        ))}
      </div>

      <Section title="Students this pool matches right now">
        {eligible.length === 0 ? (
          <Empty title="No active campaigns match these rules" />
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {eligible.map((c) => (
              <CampaignCard key={c.id} ds={ds} campaign={c} summary={summarize(ds, c)} />
            ))}
          </div>
        )}
      </Section>

      <Section title="Matches">
        <ul className="divide-y divide-line text-sm">
          {matches.map((m) => {
            const c = ds.campaigns.find((x) => x.id === m.campaignId)
            const gift = ds.donations.find((d) => d.id === m.matchOf)
            return (
              <li key={m.id} className="flex flex-wrap items-baseline gap-x-4 py-2.5">
                <span className="text-ink-3">{formatDate(m.createdAt)}</span>
                <span className="flex-1">
                  Matched {gift?.anonymous ? 'an anonymous' : `${gift?.donorName}’s`} {gift && inr(gift.amount)} gift to {c?.title}
                </span>
                <span className="tabular font-mono text-review">+{inr(m.amount)}</span>
              </li>
            )
          })}
        </ul>
      </Section>
    </>
  )
}
