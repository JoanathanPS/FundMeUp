import { Link } from 'react-router-dom'
import { TrancheBar, TrancheLegend } from '../components/Tranches'
import { PageHeader, Section } from '../components/ui'
import type { TrancheView } from '../domain/escrow'
import { FLAG_COPY } from '../domain/trust'

const demo = (states: [TrancheView['state'], number, number][]): TrancheView[] =>
  states.map(([state, amount, covered], i) => ({
    id: String(i),
    campaignId: '',
    seq: i + 1,
    title: `Milestone ${i + 1}`,
    purpose: '',
    amount,
    dueDate: '2027-01-01',
    status: state === 'released' ? 'released' : state === 'refunded' ? 'refunded' : 'pending',
    releasedAt: null,
    state,
    covered,
    progress: covered / amount,
  }))

function Flow() {
  // Account flow diagram: external → escrow → payout, pool → escrow, escrow → external/pool (refund)
  const box = 'fill-[rgb(var(--surface))] stroke-[rgb(var(--line-2))]'
  const text = 'fill-[rgb(var(--ink))] text-[13px]'
  const sub = 'fill-[rgb(var(--ink-3))] text-[11px]'
  return (
    <svg viewBox="0 0 640 230" className="w-full max-w-3xl" role="img" aria-label="Money flows from donors and pools into a campaign's escrow account, and out to payout or back as refunds.">
      <defs>
        <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" className="fill-[rgb(var(--ink-3))]" />
        </marker>
      </defs>
      <rect x="10" y="30" width="140" height="56" rx="8" className={box} />
      <text x="80" y="55" textAnchor="middle" className={text}>external</text>
      <text x="80" y="73" textAnchor="middle" className={sub}>payment rail</text>

      <rect x="10" y="150" width="140" height="56" rx="8" className={box} />
      <text x="80" y="175" textAnchor="middle" className={text}>pool:&lt;id&gt;</text>
      <text x="80" y="193" textAnchor="middle" className={sub}>sponsor budget</text>

      <rect x="250" y="88" width="150" height="60" rx="8" className="fill-[rgb(var(--escrow-soft))] stroke-[rgb(var(--escrow))]" />
      <text x="325" y="114" textAnchor="middle" className={text}>escrow:&lt;campaign&gt;</text>
      <text x="325" y="132" textAnchor="middle" className={sub}>held until proof</text>

      <rect x="490" y="88" width="140" height="60" rx="8" className="fill-[rgb(var(--money-soft))] stroke-[rgb(var(--money))]" />
      <text x="560" y="114" textAnchor="middle" className={text}>payout:&lt;campaign&gt;</text>
      <text x="560" y="132" textAnchor="middle" className={sub}>paid to college</text>

      <g className="stroke-[rgb(var(--ink-3))]" fill="none" strokeWidth="1.3" markerEnd="url(#arr)">
        <path d="M150 50 C 210 50, 220 98, 248 104" />
        <path d="M150 186 C 210 186, 220 138, 248 132" />
        <path d="M400 118 L 488 118" />
      </g>
      <g className="stroke-[rgb(var(--ink-3))]" fill="none" strokeWidth="1.1" strokeDasharray="4 4" markerEnd="url(#arr)">
        <path d="M300 88 C 280 30, 200 22, 152 38" />
        <path d="M300 148 C 280 210, 200 214, 152 198" />
      </g>
      <text x="196" y="44" className={sub}>gift</text>
      <text x="196" y="182" className={sub}>match</text>
      <text x="420" y="110" className={sub}>release</text>
      <text x="225" y="16" className={sub}>refund (if closed)</text>
      <text x="225" y="226" className={sub}>refund to pool</text>
    </svg>
  )
}

export default function HowItWorks() {
  return (
    <>
      <PageHeader eyebrow="How it works" title="Escrow, milestones and proof — in detail">
        The short version: your gift waits in escrow and is released one milestone at a time after a verifier checks proof. The long
        version is below, including the exact formulas. Nothing here is a black box.
      </PageHeader>

      <Section title="1. Milestones fill in order">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="space-y-3 text-[0.95rem] leading-relaxed text-ink-2">
            <p>
              A campaign is a list of milestones (“tranches”), each with an amount and a due date. Money raised fills them strictly in order:
              milestone 2 starts filling only when milestone 1 is fully covered.
            </p>
            <p>
              A milestone’s state is <em>derived</em> from the ledger, never typed in by anyone: <strong className="text-ink">funding</strong>{' '}
              while it fills, <strong className="text-ink">ready</strong> once covered, <strong className="text-ink">in review</strong> after
              the student uploads proof, <strong className="text-ink">released</strong> after a verifier approves.
            </p>
            <p>Students can only submit proof for the next unreleased milestone, and only once it’s fully funded.</p>
          </div>
          <div className="space-y-5 rounded-lg border border-line bg-surface p-5">
            {[
              ['Just started', demo([['funding', 40, 12], ['locked', 40, 0], ['locked', 20, 0]])],
              ['First milestone ready for proof', demo([['ready', 40, 40], ['funding', 40, 9], ['locked', 20, 0]])],
              ['Proof submitted', demo([['in_review', 40, 40], ['funding', 40, 22], ['locked', 20, 0]])],
              ['Released, second filling', demo([['released', 40, 40], ['funding', 40, 31], ['locked', 20, 0]])],
            ].map(([label, t]) => (
              <div key={label as string}>
                <div className="mb-1.5 text-xs text-ink-3">{label as string}</div>
                <TrancheBar tranches={t as TrancheView[]} height={12} />
              </div>
            ))}
            <TrancheLegend />
          </div>
        </div>
      </Section>

      <Section title="2. A double-entry ledger" className="scroll-mt-24">
        <div id="ledger" className="grid gap-8 lg:grid-cols-[1fr_1.2fr]">
          <div className="space-y-3 text-[0.95rem] leading-relaxed text-ink-2">
            <p>
              Every movement of money is a transaction with two legs that sum to zero: −₹1,000 from <code>external</code>, +₹1,000 to{' '}
              <code>escrow:campaign</code>. Balances (raised, in escrow, released) are computed by summing legs — there is no “raised”
              column to drift out of sync.
            </p>
            <p>
              In Postgres, a <em>deferred constraint trigger</em> rejects any transaction whose legs don’t sum to zero at commit, and the
              table is append-only: mistakes are fixed with a reversing entry, never an edit. All amounts are integer paise.
            </p>
            <p>
              The <Link to="/ledger" className="text-ink underline">public ledger</Link> re-runs the balance check in your browser.
            </p>
          </div>
          <Flow />
        </div>
      </Section>

      <Section title="3. Matching pools">
        <div className="space-y-3 text-[0.95rem] leading-relaxed text-ink-2">
          <p>
            A sponsor funds a pool with rules: fields, states, a ratio and a per-student cap. When you give, the most generous qualifying
            pool adds:
          </p>
          <pre className="overflow-x-auto rounded-md bg-surface p-4 font-mono text-sm text-ink">
            match = floor(min(gift × ratio, cap − already matched for this student, pool balance, goal left after your gift))
          </pre>
          <p>One pool per gift, recorded as its own ledger transaction from <code>pool:id</code> to escrow, linked to your gift.</p>
        </div>
      </Section>

      <Section title="4. Proof and verification">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="space-y-3 text-[0.95rem] leading-relaxed text-ink-2">
            <p>
              The student uploads a receipt, fee demand or marksheet. Before a person looks at it, automated checks run. They don’t decide
              anything — they tell the verifier where to look, and high-risk proofs go to the top of the queue.
            </p>
            <p>
              On approval, exactly the milestone’s amount moves from escrow to payout. Most campaigns pay the institution’s fee account,
              not the student.
            </p>
          </div>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface text-sm">
            {Object.entries(FLAG_COPY).map(([k, f]) => (
              <li key={k} className="p-4">
                <div className="font-medium">
                  {f.label} <span className={f.severity === 'high' ? 'text-danger' : 'text-review'}>· {f.severity}</span>
                </div>
                <div className="mt-0.5 text-ink-2">{f.detail}</div>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section title="5. Trust score">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] text-sm">
            <tbody>
              {[
                ['Institution email', 25, 'The student’s account email is on the institution’s domain (verified by sign-in link).'],
                ['Enrolment checked', 25, 'A verifier reviewed an enrolment document.'],
                ['Paid to institution', 15, 'Released money goes straight to the fee account.'],
                ['Proof track record', 25, 'Share of reviewed proofs that were approved.'],
                ['Keeps donors posted', 10, 'Posted an update in the last 45 days.'],
              ].map(([l, p, d]) => (
                <tr key={l as string} className="border-t border-line align-top">
                  <td className="py-3 pr-4 font-medium">{l}</td>
                  <td className="tabular py-3 pr-4 font-mono">{p}</td>
                  <td className="py-3 text-ink-2">{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="6. If a campaign closes early">
        <div className="space-y-3 text-[0.95rem] leading-relaxed text-ink-2">
          <p>
            A student can close their campaign (say, they won a state scholarship), and a verifier can close one that turns out to be
            fraudulent. Released money stays released. Everything still in escrow is refunded pro-rata:
          </p>
          <pre className="overflow-x-auto rounded-md bg-surface p-4 font-mono text-sm text-ink">
            refund(contribution) = floor(escrow × contribution / total raised)   // remainder → largest contribution
          </pre>
          <p>People’s refunds go back through the payment rail; matched money goes back into its pool to match someone else.</p>
        </div>
      </Section>

      <Section title="7. Milestone pledges and concerns">
        <div className="space-y-3 text-[0.95rem] leading-relaxed text-ink-2">
          <p>
            <strong className="text-ink">Milestone pledges</strong> are recurring gifts triggered by progress instead of a calendar: “give ₹1,000
            every time this student unlocks a milestone”. When a verifier approves a release, each active pledge becomes an ordinary gift
            (escrowed, matchable, refundable) in the same database transaction, capped at what the campaign still needs.
          </p>
          <p>
            <strong className="text-ink">Concerns</strong> let anyone who gave ask a question or flag a problem about a campaign or a specific
            milestone. A verifier must answer publicly — the answer sits on the campaign page next to the question.
          </p>
        </div>
      </Section>

      <Section title="What’s not real yet">
        <ul className="list-disc space-y-1.5 pl-5 text-[0.95rem] text-ink-2">
          <li>Payments are in test mode. In production, the database’s donate function is called by a payment webhook after capture.</li>
          <li>Payouts are ledger entries; wiring them to bank transfers to institutions is the next step.</li>
          <li>Institution identity relies on email domains and a manual check; there’s no registry integration.</li>
        </ul>
      </Section>
    </>
  )
}
