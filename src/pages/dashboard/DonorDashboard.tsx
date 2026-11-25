import { Download } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { TrancheBar } from '../../components/Tranches'
import { Button, ButtonLink, Empty, Pill, Section, Stat, cx } from '../../components/ui'
import { useData, useStore } from '../../data/store'
import { summarize, summarizePool } from '../../domain/escrow'
import { FIELDS, STATES, type Profile } from '../../domain/types'
import { formatDate, inr } from '../../lib/format'

function Interests({ me }: { me: Profile }) {
  const { run } = useStore()
  const [fields, setFields] = useState(me.interests.fields)
  const [states, setStates] = useState(me.interests.states)
  const dirty = fields.join() !== me.interests.fields.join() || states.join() !== me.interests.states.join()
  const chip = (on: boolean) =>
    cx('rounded-full border px-3 py-1 text-sm', on ? 'border-ink bg-ink text-paper' : 'border-line-2 text-ink-2 hover:border-ink-3')
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  return (
    <div className="space-y-4">
      <div>
        <div className="mb-2 text-sm text-ink-3">Fields</div>
        <div className="flex flex-wrap gap-2">
          {FIELDS.map((f) => (
            <button key={f} className={chip(fields.includes(f))} onClick={() => setFields(toggle(fields, f))}>
              {f}
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="mb-2 text-sm text-ink-3">States</div>
        <div className="flex flex-wrap gap-2">
          {STATES.map((s) => (
            <button key={s} className={chip(states.includes(s))} onClick={() => setStates(toggle(states, s))}>
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-3">
        <Button disabled={!dirty} onClick={() => run((b) => b.updateProfile({ interests: { fields, states } }), 'Interests saved')}>
          Save interests
        </Button>
        <ButtonLink to="/explore?sort=for_you" variant="ghost">
          See your matches →
        </ButtonLink>
      </div>
    </div>
  )
}

export default function DonorDashboard({ me }: { me: Profile }) {
  const ds = useData()
  const { run } = useStore()
  const gifts = ds.donations.filter((d) => d.donorId === me.id && !d.poolId)
  const giftIds = new Set(gifts.map((g) => g.id))
  const matchesForMe = ds.donations.filter((d) => d.matchOf && giftIds.has(d.matchOf))
  const refundedToMe = ds.ledger
    .filter((e) => e.kind === 'refund' && e.account === 'external' && e.donationId && giftIds.has(e.donationId))
    .reduce((s, e) => s + e.amount, 0)

  // Attribute released / escrowed money to this donor pro-rata to their share of each campaign.
  const byCampaign = [...new Set(gifts.map((g) => g.campaignId))].map((cid) => {
    const campaign = ds.campaigns.find((c) => c.id === cid)!
    const s = summarize(ds, campaign)
    const mine = gifts.filter((g) => g.campaignId === cid).reduce((a, g) => a + g.amount, 0)
    const matched = matchesForMe.filter((m) => m.campaignId === cid).reduce((a, m) => a + m.amount, 0)
    const share = s.raised ? mine / s.raised : 0
    return { campaign, s, mine, matched, released: Math.round(share * s.released), escrow: Math.round(share * s.escrow) }
  })
  const total = gifts.reduce((s, g) => s + g.amount, 0)
  const released = byCampaign.reduce((s, x) => s + x.released, 0)
  const escrow = byCampaign.reduce((s, x) => s + x.escrow, 0)
  const pools = ds.pools.filter((p) => p.sponsorId === me.id)

  const downloadStatement = () => {
    const rows = [
      ['date', 'student', 'campaign', 'amount_inr', 'matched_inr'],
      ...gifts.map((g) => {
        const c = ds.campaigns.find((x) => x.id === g.campaignId)!
        const st = ds.profiles.find((p) => p.id === c.studentId)
        const m = matchesForMe.find((x) => x.matchOf === g.id)
        return [g.createdAt.slice(0, 10), st?.displayName ?? '', c.title, String(g.amount / 100), String((m?.amount ?? 0) / 100)]
      }),
    ]
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = 'fundmeup-statement.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-6 rounded-lg border border-line bg-surface p-6 sm:grid-cols-5">
        <Stat label="You gave" value={inr(total)} sub={`${gifts.length} gifts`} />
        <Stat label="Matched for you" value={inr(matchesForMe.reduce((s, m) => s + m.amount, 0))} tone="review" sub="by pools" />
        <Stat label="Released" value={inr(released)} tone="money" sub="your share, after proof" />
        <Stat label="In escrow" value={inr(escrow)} tone="escrow" sub="your share, waiting" />
        <Stat label="Refunded" value={inr(refundedToMe)} sub="from closed campaigns" />
      </div>

      <Section
        title="Students you back"
        action={
          gifts.length > 0 && (
            <button onClick={downloadStatement} className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink">
              <Download size={14} /> Statement (CSV)
            </button>
          )
        }
      >
        {byCampaign.length === 0 ? (
          <Empty title="Nothing yet">
            <ButtonLink to="/explore" className="mt-3">
              Find a student
            </ButtonLink>
          </Empty>
        ) : (
          <ul className="space-y-4">
            {byCampaign.map(({ campaign, s, mine, matched, released }) => {
              const student = ds.profiles.find((p) => p.id === campaign.studentId)
              return (
                <li key={campaign.id} className="rounded-lg border border-line bg-surface p-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <Link to={`/c/${campaign.slug}`} className="font-serif text-lg hover:underline">
                      {student?.displayName} — {campaign.title}
                    </Link>
                    {campaign.status !== 'active' && (
                      <Pill tone={campaign.status === 'completed' ? 'money' : 'danger'}>
                        {campaign.status === 'completed' ? 'Completed' : 'Closed · refunded'}
                      </Pill>
                    )}
                  </div>
                  <div className="mt-3">
                    <TrancheBar tranches={s.tranches} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-2">
                    <span>
                      You gave <span className="tabular text-ink">{inr(mine)}</span>
                      {matched > 0 && <> (+{inr(matched)} matched)</>}
                    </span>
                    <span>
                      Your share released <span className="tabular text-money">{inr(released)}</span>
                    </span>
                    {campaign.status === 'active' && s.next && (
                      <span>
                        Next: “{s.next.title}”{s.toUnlockNext > 0 ? `, ${inr(s.toUnlockNext)} to unlock` : ' — proof due'}
                      </span>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Section>

      <Section title="Milestone pledges">
        <p className="-mt-1 mb-4 text-sm text-ink-2">These give automatically each time the student unlocks a milestone.</p>
        {ds.pledges.some((p) => p.donorId === me.id && p.active) ? (
          <ul className="divide-y divide-line text-sm">
            {ds.pledges
              .filter((p) => p.donorId === me.id && p.active)
              .map((p) => {
                const c = ds.campaigns.find((x) => x.id === p.campaignId)!
                const fired = ds.donations.filter((d) => d.donorId === me.id && d.campaignId === c.id && d.message.startsWith('Milestone pledge'))
                return (
                  <li key={p.id} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 py-3">
                    <Link to={`/c/${c.slug}`} className="flex-1 font-medium hover:underline">
                      {c.title}
                    </Link>
                    <span className="tabular">{inr(p.amountPerMilestone)} per milestone</span>
                    <span className="text-ink-3">fired {fired.length}×</span>
                    <button className="text-ink-2 underline underline-offset-2 hover:text-danger" onClick={() => run((b) => b.cancelPledge(p.id), 'Pledge cancelled')}>
                      Cancel
                    </button>
                  </li>
                )
              })}
          </ul>
        ) : (
          <Empty title="No pledges yet">Open any active campaign and choose “Back every milestone”.</Empty>
        )}
      </Section>

      <Section title="Your interests">
        <p className="-mt-1 mb-4 text-sm text-ink-2">Used to rank students for you on Explore. Every ranking shows its reasons.</p>
        <Interests me={me} />
      </Section>

      <Section title="Pools you sponsor" action={<Link to="/pools/new" className="text-sm text-ink-2 hover:text-ink">New pool →</Link>}>
        {pools.length === 0 ? (
          <Empty title="Multiply other people’s gifts">
            A matching pool adds your money to every gift for students you choose.
            <div className="mt-3">
              <ButtonLink to="/pools/new" variant="secondary">
                Create a pool
              </ButtonLink>
            </div>
          </Empty>
        ) : (
          <ul className="divide-y divide-line">
            {pools.map((p) => {
              const ps = summarizePool(ds, p.id)
              return (
                <li key={p.id} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 py-3 text-sm">
                  <Link to={`/pools/${p.id}`} className="flex-1 font-medium hover:underline">
                    {p.name}
                  </Link>
                  <span className="text-ink-3">since {formatDate(p.createdAt)}</span>
                  <span className="tabular">
                    {inr(ps.spent)} matched · {inr(ps.available)} left
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </Section>
    </>
  )
}
