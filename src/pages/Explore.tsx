import { Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CampaignCard } from '../components/CampaignCard'
import { Empty, Input, PageHeader, Select, cx } from '../components/ui'
import { useData, useStore } from '../data/store'
import { summarize, summarizePool } from '../domain/escrow'
import { poolCovers, recommend } from '../domain/matching'
import { trustScore } from '../domain/trust'
import { FIELDS, STATES } from '../domain/types'

type Sort = 'for_you' | 'closest' | 'newest' | 'trust' | 'least_funded'

export default function Explore() {
  const ds = useData()
  const { me } = useStore()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const field = params.get('field') ?? ''
  const state = params.get('state') ?? ''
  const status = params.get('status') ?? 'active'
  const matchedOnly = params.get('matched') === '1'
  const hasInterests = !!me && (me.interests.fields.length > 0 || me.interests.states.length > 0)
  const sort = (params.get('sort') as Sort) ?? (hasInterests ? 'for_you' : 'closest')

  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v)
    else next.delete(k)
    setParams(next, { replace: true })
  }

  const items = useMemo(() => {
    const reasons = new Map<string, { score: number; reasons: string[] }>()
    if (sort === 'for_you' && me) for (const r of recommend(ds, me)) reasons.set(r.campaign.id, r)

    const needle = q.trim().toLowerCase()
    const list = ds.campaigns
      .filter((c) => (status === 'all' ? true : c.status === status))
      .filter((c) => !field || c.field === field)
      .filter((c) => !state || c.state === state)
      .filter((c) => {
        if (!needle) return true
        const student = ds.profiles.find((p) => p.id === c.studentId)
        const inst = ds.institutions.find((i) => i.id === c.institutionId)
        return [c.title, c.summary, c.program, c.field, c.city, student?.displayName, inst?.name].join(' ').toLowerCase().includes(needle)
      })
      .filter((c) => !matchedOnly || ds.pools.some((p) => poolCovers(p, c) && summarizePool(ds, p.id).available > 0))
      .map((c) => ({ c, s: summarize(ds, c), t: trustScore(ds, c).total, r: reasons.get(c.id) }))

    const by: Record<Sort, (a: (typeof list)[0], b: (typeof list)[0]) => number> = {
      for_you: (a, b) => (b.r?.score ?? 0) - (a.r?.score ?? 0),
      closest: (a, b) => (a.s.toUnlockNext || Infinity) - (b.s.toUnlockNext || Infinity),
      newest: (a, b) => b.c.createdAt.localeCompare(a.c.createdAt),
      trust: (a, b) => b.t - a.t,
      least_funded: (a, b) => a.s.raised / (a.s.goal || 1) - b.s.raised / (b.s.goal || 1),
    }
    return list.sort(by[sort])
  }, [ds, me, q, field, state, status, matchedOnly, sort])

  return (
    <>
      <PageHeader eyebrow="Explore" title="Students raising for their next milestone">
        Every campaign is split into milestones that unlock only with proof. Sort by what matters to you.
      </PageHeader>

      <div className="sticky top-16 z-20 -mx-4 border-b border-line bg-paper/95 px-4 py-4 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <Input placeholder="Search name, college, course…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" aria-label="Search" />
          </div>
          <Select value={field} onChange={(e) => set('field', e.target.value)} aria-label="Field">
            <option value="">All fields</option>
            {FIELDS.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </Select>
          <Select value={state} onChange={(e) => set('state', e.target.value)} aria-label="State">
            <option value="">All states</option>
            {STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
          <Select value={status} onChange={(e) => set('status', e.target.value === 'active' ? '' : e.target.value)} aria-label="Status">
            <option value="active">Raising now</option>
            <option value="completed">Completed</option>
            <option value="abandoned">Closed early</option>
            <option value="all">All</option>
          </Select>
          <Select value={sort} onChange={(e) => set('sort', e.target.value)} aria-label="Sort">
            {me && <option value="for_you">For you</option>}
            <option value="closest">Closest to unlocking</option>
            <option value="least_funded">Needs it most</option>
            <option value="trust">Highest trust</option>
            <option value="newest">Newest</option>
          </Select>
        </div>
        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={matchedOnly} onChange={(e) => set('matched', e.target.checked ? '1' : '')} className="accent-[rgb(var(--ink))]" />
          Only show students whose gifts are currently matched
        </label>
      </div>

      {sort === 'for_you' && me && !hasInterests && (
        <p className="mt-6 text-sm text-ink-2">Add interests on your dashboard to get a ranked list with reasons.</p>
      )}

      <div className={cx('mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3')}>
        {items.map(({ c, s, r }) => (
          <CampaignCard key={c.id} ds={ds} campaign={c} summary={s} reasons={sort === 'for_you' ? r?.reasons : undefined} />
        ))}
      </div>
      {items.length === 0 && (
        <div className="mt-8">
          <Empty title="No campaigns match">Try clearing a filter.</Empty>
        </div>
      )}
    </>
  )
}
