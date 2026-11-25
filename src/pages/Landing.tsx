import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { CampaignCard } from '../components/CampaignCard'
import { TrancheBar, TrancheLegend, TrancheTimeline } from '../components/Tranches'
import { ButtonLink, Section } from '../components/ui'
import { useData } from '../data/store'
import { platformTotals, summarize } from '../domain/escrow'
import { inr, inrShort, timeAgo } from '../lib/format'

const STEPS = [
  {
    title: 'A student splits the need into milestones',
    body: 'Semester fees, an exam, a laptop — each with an amount and a due date. Most campaigns pay the college’s fee account directly.',
  },
  {
    title: 'Gifts wait in escrow',
    body: 'Your money fills the milestones in order. Sponsors’ matching pools can double it. Nothing goes out yet.',
  },
  {
    title: 'Proof unlocks each milestone',
    body: 'When a milestone is fully funded the student uploads a receipt or marksheet. Automated checks run, a verifier reviews it, and only then is that milestone released.',
  },
  {
    title: 'If plans change, the rest comes back',
    body: 'If a student stops — or wins another scholarship — whatever is still in escrow is refunded pro-rata to the people and pools who gave it.',
  },
]

const COMPARE: [string, string, string][] = [
  ['When money moves', 'All at once, up front', 'One milestone at a time, after proof'],
  ['If the student drops out', 'Money is gone', 'Unreleased money is refunded pro-rata'],
  ['Where it’s paid', 'A personal account', 'Usually the college’s fee account'],
  ['What you can check', 'A progress bar', 'Every rupee, on a public double-entry ledger'],
]

export default function Landing() {
  const ds = useData()
  const totals = platformTotals(ds)
  const active = ds.campaigns.filter((c) => c.status === 'active').map((c) => ({ c, s: summarize(ds, c) }))
  const featured = active.find(({ s }) => s.tranches.some((t) => t.state === 'released')) ?? active[0]
  const closest = [...active]
    .filter(({ s }) => s.toUnlockNext > 0)
    .sort((a, b) => a.s.toUnlockNext - b.s.toUnlockNext)
    .slice(0, 3)
  const activity = [...ds.ledger]
    .filter((e) => (e.kind === 'release' || e.kind === 'donation' || e.kind === 'refund') && e.amount > 0 && !e.account.startsWith('external'))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6)

  return (
    <>
      <section className="grid gap-12 pb-16 pt-12 sm:pt-20 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
        <div>
          <h1 className="text-[2.75rem] leading-[1.04] sm:text-6xl">
            Fund a student’s next semester, <em className="text-ink-2">not a promise.</em>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-2">
            Gifts sit in escrow and are released to the college one milestone at a time — only after a verifier checks
            proof of progress. If a student stops, what’s left comes back to you.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink to="/explore" className="h-11 px-5">
              Find a student <ArrowRight size={16} />
            </ButtonLink>
            <ButtonLink to="/how-it-works" variant="secondary" className="h-11 px-5">
              How the escrow works
            </ButtonLink>
          </div>

          <dl className="mt-12 grid max-w-xl grid-cols-2 gap-x-8 gap-y-6 border-t border-line pt-6 sm:grid-cols-4">
            <div>
              <dt className="text-xs text-ink-3">Raised</dt>
              <dd className="tabular mt-1 font-serif text-2xl">{inrShort(totals.raised)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Released after proof</dt>
              <dd className="tabular mt-1 font-serif text-2xl text-money">{inrShort(totals.released)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Held in escrow</dt>
              <dd className="tabular mt-1 font-serif text-2xl text-escrow">{inrShort(totals.escrow)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Refunded</dt>
              <dd className="tabular mt-1 font-serif text-2xl">{inrShort(totals.refunded)}</dd>
            </div>
          </dl>
        </div>

        {featured && (
          <Link
            to={`/c/${featured.c.slug}`}
            className="block self-start rounded-xl border border-line bg-surface p-6 shadow-[0_1px_0_rgb(var(--line))] transition-colors hover:border-ink-3"
          >
            <div className="text-xs uppercase tracking-[0.14em] text-ink-3">A live campaign</div>
            <div className="mt-2 font-serif text-2xl leading-snug">{featured.c.title}</div>
            <div className="mt-5">
              <TrancheBar tranches={featured.s.tranches} height={14} />
              <div className="mt-3">
                <TrancheLegend />
              </div>
            </div>
            <div className="mt-6 max-h-[17rem] overflow-hidden [mask-image:linear-gradient(to_bottom,black_70%,transparent)]">
              <TrancheTimeline tranches={featured.s.tranches} />
            </div>
          </Link>
        )}
      </section>

      <Section title="How it works">
        <ol className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="bg-surface p-6">
              <div className="tabular font-mono text-sm text-ink-3">0{i + 1}</div>
              <h3 className="mt-3 text-lg leading-snug">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-2">{s.body}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Closest to unlocking" action={<Link to="/explore" className="text-sm text-ink-2 hover:text-ink">All students →</Link>}>
        <p className="-mt-1 mb-5 text-sm text-ink-2">A small gift here releases a whole semester’s fees.</p>
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {closest.map(({ c, s }) => (
            <CampaignCard key={c.id} ds={ds} campaign={c} summary={s} />
          ))}
        </div>
      </Section>

      <div className="mt-12 grid gap-12 lg:grid-cols-[1.3fr_1fr]">
        <Section title="Why escrow" className="!mt-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem] text-sm">
              <thead>
                <tr className="text-left text-ink-3">
                  <th className="py-2 pr-4 font-normal" />
                  <th className="py-2 pr-4 font-normal">Typical crowdfunding</th>
                  <th className="py-2 font-medium text-ink">FundMeUp</th>
                </tr>
              </thead>
              <tbody>
                {COMPARE.map(([k, a, b]) => (
                  <tr key={k} className="border-t border-line align-top">
                    <td className="py-3 pr-4 text-ink-3">{k}</td>
                    <td className="py-3 pr-4 text-ink-2">{a}</td>
                    <td className="py-3">{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="Just now" className="!mt-0" action={<Link to="/ledger" className="text-sm text-ink-2 hover:text-ink">Ledger →</Link>}>
          <ul className="divide-y divide-line text-sm">
            {activity.map((e) => {
              const c = ds.campaigns.find((x) => x.id === e.campaignId)
              const student = ds.profiles.find((p) => p.id === c?.studentId)
              return (
                <li key={e.id} className="flex items-baseline gap-3 py-2.5">
                  <span
                    className={
                      e.kind === 'release' ? 'text-money' : e.kind === 'refund' ? 'text-ink-3' : 'text-escrow'
                    }
                  >
                    ●
                  </span>
                  <span className="min-w-0 flex-1">
                    {e.kind === 'release' && <>Released to {student?.displayName.split(' ')[0]}’s college</>}
                    {e.kind === 'donation' && <>Gift to {student?.displayName.split(' ')[0]}</>}
                    {e.kind === 'refund' && <>Refunded from {student?.displayName.split(' ')[0]}’s campaign</>}
                    <span className="block text-xs text-ink-3">{timeAgo(e.createdAt)}</span>
                  </span>
                  <span className="tabular font-mono">{inr(e.amount)}</span>
                </li>
              )
            })}
          </ul>
        </Section>
      </div>

      <section className="mt-20 grid gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-2">
        <div className="bg-surface p-8">
          <h2 className="text-2xl">Studying and short on fees?</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">
            Split what you need into milestones. Sign up with your college email and you’re verified on day one.
          </p>
          <ButtonLink to="/start" className="mt-5">
            Start a campaign
          </ButtonLink>
        </div>
        <div className="bg-surface p-8">
          <h2 className="text-2xl">Want your money to go further?</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">
            Fund a matching pool for a field or a state. Every gift to a qualifying student is multiplied by your pool.
          </p>
          <ButtonLink to="/pools" variant="secondary" className="mt-5">
            See matching pools
          </ButtonLink>
        </div>
      </section>
    </>
  )
}
