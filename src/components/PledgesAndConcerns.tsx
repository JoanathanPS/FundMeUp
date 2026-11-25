import { MessageSquareWarning, Repeat } from 'lucide-react'
import { useState } from 'react'
import { useStore } from '../data/store'
import { MIN_PLEDGE } from '../domain/operations'
import type { Campaign, Concern, Dataset } from '../domain/types'
import { formatDate, inr, timeAgo, toPaise } from '../lib/format'
import { Button, Empty, Input, Pill, Select, Textarea } from './ui'

/** "Back every milestone": a standing gift that fires each time a milestone is released. */
export function PledgeBox({ ds, campaign }: { ds: Dataset; campaign: Campaign }) {
  const { me, run } = useStore()
  const [rupees, setRupees] = useState('1000')
  const active = ds.pledges.filter((p) => p.campaignId === campaign.id && p.active)
  const mine = me && active.find((p) => p.donorId === me.id)
  const perMilestone = active.reduce((s, p) => s + p.amountPerMilestone, 0)
  if (campaign.status !== 'active') return null

  return (
    <div className="rounded-lg border border-line bg-surface p-5">
      <div className="flex items-center gap-2 font-serif text-xl">
        <Repeat size={17} className="text-ink-3" /> Back every milestone
      </div>
      <p className="mt-1 text-sm text-ink-2">
        Give automatically each time this student proves progress and a milestone is released. Recurring giving that follows results,
        not the calendar.
      </p>
      {active.length > 0 && (
        <p className="mt-3 text-sm">
          <span className="tabular font-medium">{active.length}</span> {active.length === 1 ? 'person has' : 'people have'} pledged{' '}
          <span className="tabular font-medium">{inr(perMilestone)}</span> per milestone.
        </p>
      )}
      {mine ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-md bg-paper p-3 text-sm">
          <span>
            You give <span className="tabular font-medium">{inr(mine.amountPerMilestone)}</span> on every unlock.
          </span>
          <button className="text-ink-2 underline underline-offset-2 hover:text-danger" onClick={() => run((b) => b.cancelPledge(mine.id), 'Pledge cancelled')}>
            Cancel
          </button>
        </div>
      ) : me?.role === 'donor' ? (
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void run((b) => b.createPledge({ campaignId: campaign.id, amountPerMilestone: toPaise(rupees || 0) }), 'Pledge saved — it fires on the next release')
          }}
        >
          <div className="relative flex-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3">₹</span>
            <Input inputMode="numeric" className="pl-7 tabular" value={rupees} onChange={(e) => setRupees(e.target.value.replace(/[^\d]/g, ''))} aria-label="Pledge per milestone" />
          </div>
          <Button type="submit" variant="secondary" disabled={toPaise(rupees || 0) < MIN_PLEDGE}>
            Pledge
          </Button>
        </form>
      ) : (
        <p className="mt-3 text-xs text-ink-3">Sign in as a donor to pledge.</p>
      )}
    </div>
  )
}

const STATUS_TONE = { open: 'review', dismissed: 'neutral', upheld: 'danger' } as const
const STATUS_LABEL = { open: 'Open', dismissed: 'Answered', upheld: 'Upheld' } as const

export function ConcernList({ ds, concerns, resolvable = false }: { ds: Dataset; concerns: Concern[]; resolvable?: boolean }) {
  return (
    <ul className="space-y-4">
      {concerns.map((c) => (
        <ConcernItem key={c.id} ds={ds} concern={c} resolvable={resolvable} />
      ))}
    </ul>
  )
}

function ConcernItem({ ds, concern, resolvable }: { ds: Dataset; concern: Concern; resolvable: boolean }) {
  const { run } = useStore()
  const [note, setNote] = useState('')
  const who = ds.profiles.find((p) => p.id === concern.raisedBy)
  const verifier = ds.profiles.find((p) => p.id === concern.resolvedBy)
  const tranche = ds.tranches.find((t) => t.id === concern.trancheId)
  const campaign = ds.campaigns.find((c) => c.id === concern.campaignId)
  return (
    <li className="rounded-lg border border-line bg-surface p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
        <Pill tone={STATUS_TONE[concern.status]}>{STATUS_LABEL[concern.status]}</Pill>
        <span>
          {who?.displayName} · {timeAgo(concern.createdAt)}
        </span>
        {tranche && <span>· about “{tranche.title}”</span>}
        {resolvable && campaign && <span>· {campaign.title}</span>}
      </div>
      <p className="mt-2">{concern.body}</p>
      {concern.status !== 'open' && (
        <div className="mt-3 border-l-2 border-line-2 pl-3 text-ink-2">
          <span className="text-xs text-ink-3">
            {verifier?.displayName}, {concern.resolvedAt && formatDate(concern.resolvedAt)}:
          </span>
          <p className="mt-0.5">{concern.resolution}</p>
        </div>
      )}
      {resolvable && concern.status === 'open' && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Public answer (required)" className="min-w-[14rem] flex-1" />
          <Button variant="secondary" disabled={!note.trim()} onClick={() => run((b) => b.resolveConcern({ concernId: concern.id, outcome: 'dismissed', note }), 'Answered')}>
            Answer & close
          </Button>
          <Button variant="danger" disabled={!note.trim()} onClick={() => run((b) => b.resolveConcern({ concernId: concern.id, outcome: 'upheld', note }), 'Concern upheld')}>
            Uphold
          </Button>
        </div>
      )}
    </li>
  )
}

export function ConcernsSection({ ds, campaign }: { ds: Dataset; campaign: Campaign }) {
  const { me, run } = useStore()
  const [body, setBody] = useState('')
  const [trancheId, setTrancheId] = useState('')
  const concerns = ds.concerns.filter((c) => c.campaignId === campaign.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const gave = !!me && ds.donations.some((d) => d.campaignId === campaign.id && d.donorId === me.id && !d.poolId)
  const tranches = ds.tranches.filter((t) => t.campaignId === campaign.id).sort((a, b) => a.seq - b.seq)

  return (
    <>
      <p className="-mt-1 mb-4 text-sm text-ink-2">
        Anyone who gave can ask a question or flag a problem. A verifier answers publicly; an upheld concern can lead to the campaign
        being closed and escrow refunded.
      </p>
      {concerns.length === 0 ? <Empty title="No concerns raised" /> : <ConcernList ds={ds} concerns={concerns} />}
      {gave && (
        <form
          className="mt-5 space-y-3"
          onSubmit={async (e) => {
            e.preventDefault()
            const ok = await run((b) => b.raiseConcern({ campaignId: campaign.id, trancheId: trancheId || null, body }), 'Concern sent to verifiers')
            if (ok !== undefined) setBody('')
          }}
        >
          <div className="flex items-center gap-2 text-sm font-medium">
            <MessageSquareWarning size={15} className="text-ink-3" /> Raise a concern
          </div>
          <Textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="What should a verifier look into?" />
          <div className="flex flex-wrap gap-2">
            <Select value={trancheId} onChange={(e) => setTrancheId(e.target.value)} className="max-w-xs">
              <option value="">The campaign in general</option>
              {tranches.map((t) => (
                <option key={t.id} value={t.id}>
                  “{t.title}”
                </option>
              ))}
            </Select>
            <Button type="submit" variant="secondary" disabled={body.trim().length < 20}>
              Send
            </Button>
          </div>
        </form>
      )}
    </>
  )
}
