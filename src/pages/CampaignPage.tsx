import { BadgeCheck, Building2, HandHeart, ShieldCheck, Sparkles, User } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ConcernsSection, PledgeBox } from '../components/PledgesAndConcerns'
import { TrancheBar, TrancheLegend, TrancheTimeline } from '../components/Tranches'
import { Avatar, Button, ButtonLink, Empty, Field, Input, Pill, Section, Stat, Textarea, cx } from '../components/ui'
import { useData, useStore } from '../data/store'
import { summarize, type CampaignSummary } from '../domain/escrow'
import { quoteMatch } from '../domain/matching'
import { MIN_GIFT } from '../domain/operations'
import { trustScore } from '../domain/trust'
import type { Campaign, Dataset } from '../domain/types'
import { formatDate, inr, timeAgo, toPaise } from '../lib/format'
import NotFound from './NotFound'

/** Which milestones a gift of `amount` would land in, given what's raised so far. */
function allocation(summary: CampaignSummary, amount: number) {
  let start = summary.raised
  const end = start + amount
  const out: { title: string; amount: number }[] = []
  let cursor = 0
  for (const t of summary.tranches) {
    const lo = cursor
    const hi = cursor + t.amount
    cursor = hi
    const overlap = Math.min(end, hi) - Math.max(start, lo)
    if (overlap > 0) out.push({ title: t.title, amount: overlap })
  }
  return out
}

function DonateBox({ ds, campaign, summary }: { ds: Dataset; campaign: Campaign; summary: CampaignSummary }) {
  const { me, run } = useStore()
  const [rupees, setRupees] = useState('1000')
  const [message, setMessage] = useState('')
  const [guestName, setGuestName] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [busy, setBusy] = useState(false)
  const institution = ds.institutions.find((i) => i.id === campaign.institutionId)

  const amount = Math.min(toPaise(rupees || 0), summary.remaining)
  const valid = amount >= MIN_GIFT
  const quote = valid ? quoteMatch(ds, campaign, amount, summary.remaining) : null
  const total = amount + (quote?.amount ?? 0)
  const lands = useMemo(() => (valid ? allocation(summary, total) : []), [summary, total, valid])
  const own = me?.id === campaign.studentId
  const presets = [500, 1000, 2500, 5000].filter((r) => toPaise(r) <= summary.remaining)

  if (campaign.status !== 'active') {
    return (
      <div className="rounded-lg border border-line bg-surface p-5 text-sm text-ink-2">
        {campaign.status === 'completed'
          ? 'Every milestone has been funded, proven and released. Thank you to everyone who gave.'
          : 'This campaign was closed early. Everything still in escrow was refunded to donors and matching pools.'}
      </div>
    )
  }

  return (
    <form
      id="give"
      className="scroll-mt-24 rounded-lg border border-line bg-surface p-5"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        const r = await run(
          (b) => b.donate({ campaignId: campaign.id, amount, message, anonymous, guestName }),
          (r) => (r.matched ? `Thank you! ${r.poolName} added ${inr(r.matched)}.` : 'Thank you! Your gift is in escrow.'),
        )
        setBusy(false)
        if (r) setMessage('')
      }}
    >
      <div className="font-serif text-xl">Give to this campaign</div>
      <div className="mt-4 grid grid-cols-4 gap-2">
        {presets.map((r) => (
          <button
            type="button"
            key={r}
            onClick={() => setRupees(String(r))}
            className={cx(
              'h-9 rounded-md border text-sm tabular',
              Number(rupees) === r ? 'border-ink bg-ink text-paper' : 'border-line-2 hover:border-ink-3',
            )}
          >
            ₹{r.toLocaleString('en-IN')}
          </button>
        ))}
      </div>
      <div className="relative mt-3">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3">₹</span>
        <Input
          inputMode="numeric"
          className="pl-7 tabular"
          value={rupees}
          onChange={(e) => setRupees(e.target.value.replace(/[^\d]/g, ''))}
          aria-label="Amount in rupees"
        />
      </div>
      {toPaise(rupees || 0) > summary.remaining && (
        <div className="mt-1 text-xs text-review">This campaign only needs {inr(summary.remaining)} more.</div>
      )}

      {valid && (
        <div className="mt-4 rounded-md bg-paper p-3 text-sm">
          {quote && (
            <div className="mb-2 flex items-start gap-2 text-review">
              <Sparkles size={15} className="mt-0.5 shrink-0" />
              <span>
                <strong className="font-medium">{quote.pool.name}</strong> adds {inr(quote.amount)} — {inr(total)} in total.
              </span>
            </div>
          )}
          <div className="text-ink-2">
            Goes into escrow for{' '}
            {lands.map((l, i) => (
              <span key={l.title}>
                {i > 0 && (i === lands.length - 1 ? ' and ' : ', ')}
                <span className="text-ink">“{l.title}”</span>
              </span>
            ))}
            . Released to {campaign.payoutTo === 'institution' ? institution?.name : 'the student'} only after proof is verified.
          </div>
        </div>
      )}

      {!me && (
        <Field label="Your name" className="mt-4" hint="Optional. Shown with your gift unless you give anonymously.">
          <Input value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder="Guest" />
        </Field>
      )}
      <Field label="Message" className="mt-4">
        <Textarea rows={2} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={280} placeholder="A note for the student (optional)" />
      </Field>
      <label className="mt-3 flex items-center gap-2 text-sm text-ink-2">
        <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
        Give anonymously
      </label>
      <Button type="submit" className="mt-4 h-11 w-full" disabled={!valid || busy || own}>
        <HandHeart size={16} />
        {own ? 'This is your campaign' : `Give ${valid ? inr(amount) : ''}`}
      </Button>
      <p className="mt-2 text-center text-xs text-ink-3">Test mode — no real payment is taken.</p>
    </form>
  )
}

function TrustPanel({ ds, campaign }: { ds: Dataset; campaign: Campaign }) {
  const t = trustScore(ds, campaign)
  return (
    <div className="rounded-lg border border-line bg-surface p-5">
      <div className="flex items-baseline justify-between">
        <div className="flex items-center gap-2 font-serif text-xl">
          <ShieldCheck size={18} className="text-ink-3" /> Trust score
        </div>
        <div className="tabular font-serif text-3xl">
          {t.total}
          <span className="text-base text-ink-3">/100</span>
        </div>
      </div>
      <p className="mt-1 text-xs text-ink-3">Every point comes from something you can check. No hidden model.</p>
      <ul className="mt-4 space-y-3">
        {t.signals.map((s) => (
          <li key={s.key} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className={s.earned ? '' : 'text-ink-3'}>{s.label}</span>
              <span className="tabular font-mono text-xs text-ink-3">
                {s.earned}/{s.max}
              </span>
            </div>
            <div className="mt-1 h-1 overflow-hidden rounded bg-line">
              <div className="h-full bg-money" style={{ width: `${(s.earned / s.max) * 100}%` }} />
            </div>
            <div className="mt-1 text-xs text-ink-3">{s.detail}</div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function VerifierTools({ campaign }: { campaign: Campaign }) {
  const { me, run } = useStore()
  if (me?.role !== 'verifier' || campaign.status !== 'active') return null
  return (
    <div className="rounded-lg border border-review/40 bg-review-soft/40 p-5 text-sm">
      <div className="font-medium">Verifier tools</div>
      <div className="mt-3 flex flex-wrap gap-2">
        {!campaign.enrolmentVerified && (
          <Button variant="secondary" onClick={() => run((b) => b.verifyEnrolment(campaign.id), 'Enrolment marked as checked')}>
            Mark enrolment checked
          </Button>
        )}
        <Button
          variant="danger"
          onClick={() => {
            const reason = prompt('Why is this campaign being closed? Escrow will be refunded pro-rata.')
            if (reason) void run((b) => b.abandonCampaign({ campaignId: campaign.id, reason }), 'Campaign closed and escrow refunded')
          }}
        >
          Close & refund
        </Button>
      </div>
    </div>
  )
}

export default function CampaignPage() {
  const { slug } = useParams()
  const ds = useData()
  const { me } = useStore()
  const campaign = ds.campaigns.find((c) => c.slug === slug)
  if (!campaign) return <NotFound />

  const summary = summarize(ds, campaign)
  const student = ds.profiles.find((p) => p.id === campaign.studentId)!
  const institution = ds.institutions.find((i) => i.id === campaign.institutionId)!
  const updates = ds.updates.filter((u) => u.campaignId === campaign.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const gifts = ds.donations.filter((d) => d.campaignId === campaign.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const ledger = ds.ledger
    .filter((e) => e.campaignId === campaign.id && (e.account.startsWith('escrow:') || e.account.startsWith('payout:')))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return (
    <div className="grid gap-10 pt-10 lg:grid-cols-[1fr_22rem] lg:gap-12">
      <article className="min-w-0">
        <div className="flex items-center gap-3 text-sm">
          <Avatar profile={student} size={44} />
          <div>
            <div className="font-medium">{student.displayName}</div>
            <div className="text-ink-3">
              {campaign.program}, year {campaign.yearOfStudy} · {institution.name}, {institution.city}
            </div>
          </div>
        </div>
        <h1 className="mt-6 text-4xl leading-[1.08] sm:text-5xl">{campaign.title}</h1>
        <p className="mt-4 text-lg text-ink-2">{campaign.summary}</p>
        <div className="mt-4 flex flex-wrap gap-1.5">
          <Pill>{campaign.field}</Pill>
          <Pill>{campaign.state}</Pill>
          {campaign.payoutTo === 'institution' ? (
            <Pill>
              <Building2 size={12} /> Paid to {institution.name}
            </Pill>
          ) : (
            <Pill>
              <User size={12} /> Paid to student
            </Pill>
          )}
          {campaign.emailVerified && (
            <Pill tone="money">
              <BadgeCheck size={12} /> @{institution.emailDomain}
            </Pill>
          )}
          {campaign.pledgeForward && <Pill tone="escrow">Pledged to pay it forward</Pill>}
          {campaign.status === 'completed' && <Pill tone="money">Completed</Pill>}
          {campaign.status === 'abandoned' && <Pill tone="danger">Closed early · refunded</Pill>}
          {ds.concerns.some((c) => c.campaignId === campaign.id && c.status === 'open') && <Pill tone="review">Open concern</Pill>}
        </div>

        <div className="mt-8 rounded-lg border border-line bg-surface p-5">
          <TrancheBar tranches={summary.tranches} height={16} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <TrancheLegend />
            <span className="tabular text-sm text-ink-2">
              {inr(summary.raised)} of {inr(summary.goal)}
            </span>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-5 border-t border-line pt-5 sm:grid-cols-4">
            <Stat label="Released" value={inr(summary.released)} tone="money" />
            <Stat label="In escrow" value={inr(summary.escrow)} tone="escrow" />
            <Stat label="Matched" value={inr(summary.matched)} sub="by pools" />
            <Stat label="Supporters" value={summary.supporters} />
          </div>
          {summary.refunded > 0 && <div className="mt-4 text-sm text-ink-2">{inr(summary.refunded)} was refunded when the campaign closed.</div>}
        </div>

        {me?.id === campaign.studentId && (
          <div className="mt-4 flex items-center justify-between gap-4 rounded-lg border border-escrow/30 bg-escrow-soft/50 p-4 text-sm">
            <span>This is your campaign. Submit proof and post updates from your dashboard.</span>
            <ButtonLink to="/dashboard" variant="secondary">
              Dashboard
            </ButtonLink>
          </div>
        )}

        <Section title="Story">
          <div className="max-w-prose space-y-4 text-[1.05rem] leading-relaxed">
            {campaign.story.split(/\n{2,}/).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </Section>

        <Section title="Milestones">
          <TrancheTimeline tranches={summary.tranches} />
        </Section>

        <Section title={`Updates (${updates.length})`}>
          {updates.length === 0 ? (
            <Empty title="No updates yet" />
          ) : (
            <ol className="space-y-6">
              {updates.map((u) => {
                const t = summary.tranches.find((x) => x.id === u.trancheId)
                return (
                  <li key={u.id} className="border-l-2 border-line-2 pl-4">
                    <div className="text-xs text-ink-3">
                      {formatDate(u.createdAt)}
                      {t && <> · about “{t.title}”</>}
                    </div>
                    <p className="mt-1 leading-relaxed">{u.body}</p>
                  </li>
                )
              })}
            </ol>
          )}
        </Section>

        <Section title={`Supporters (${summary.supporters})`}>
          {gifts.length === 0 ? (
            <Empty title="Be the first to give" />
          ) : (
            <ul className="divide-y divide-line">
              {gifts.map((g) => (
                <li key={g.id} className={cx('flex gap-3 py-3 text-sm', g.poolId && 'pl-6')}>
                  <div className="min-w-0 flex-1">
                    <div>
                      {g.poolId ? (
                        <span className="inline-flex items-center gap-1.5 text-review">
                          <Sparkles size={13} />
                          <Link to={`/pools/${g.poolId}`} className="hover:underline">
                            {g.donorName}
                          </Link>{' '}
                          matched
                        </span>
                      ) : (
                        <span className="font-medium">{g.anonymous ? 'Anonymous' : g.donorName}</span>
                      )}
                      <span className="text-ink-3"> · {timeAgo(g.createdAt)}</span>
                    </div>
                    {g.message && <p className="mt-0.5 text-ink-2">“{g.message}”</p>}
                  </div>
                  <div className="tabular font-mono">{inr(g.amount)}</div>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={`Concerns (${ds.concerns.filter((c) => c.campaignId === campaign.id).length})`}>
          <ConcernsSection ds={ds} campaign={campaign} />
        </Section>

        <Section title="Ledger" action={<Link to="/ledger" className="text-sm text-ink-2 hover:text-ink">Whole platform →</Link>}>
          <p className="-mt-1 mb-3 text-sm text-ink-2">Every movement in and out of this campaign’s escrow account.</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm">
              <thead className="text-left text-xs text-ink-3">
                <tr>
                  <th className="py-2 font-normal">Date</th>
                  <th className="py-2 font-normal">Account</th>
                  <th className="py-2 font-normal">Memo</th>
                  <th className="py-2 text-right font-normal">Amount</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {ledger.map((e) => (
                  <tr key={e.id} className="border-t border-line">
                    <td className="py-2 pr-3 text-ink-3">{formatDate(e.createdAt)}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{e.account.split(':')[0]}</td>
                    <td className="py-2 pr-3 text-ink-2">{e.memo}</td>
                    <td className={cx('py-2 text-right font-mono', e.amount > 0 ? 'text-money' : 'text-ink-2')}>
                      {e.amount > 0 ? '+' : '−'}
                      {inr(Math.abs(e.amount))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      </article>

      {campaign.status === 'active' && me?.id !== campaign.studentId && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur lg:hidden">
          <a href="#give" className="flex h-11 w-full items-center justify-center gap-2 rounded-md bg-ink text-sm font-medium text-paper">
            Give to {student.displayName.split(' ')[0]} · {inr(summary.toUnlockNext)} to unlock next
          </a>
        </div>
      )}

      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <DonateBox ds={ds} campaign={campaign} summary={summary} />
        <PledgeBox ds={ds} campaign={campaign} />
        <TrustPanel ds={ds} campaign={campaign} />
        <VerifierTools campaign={campaign} />
      </aside>
    </div>
  )
}
