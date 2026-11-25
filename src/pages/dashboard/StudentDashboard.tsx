import { Copy, FileUp } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { TrancheBar, TrancheLegend } from '../../components/Tranches'
import { Button, ButtonLink, Empty, Field, Input, Pill, Section, Select, Stat, Textarea } from '../../components/ui'
import { useData, useStore } from '../../data/store'
import { submittableTranche, summarize } from '../../domain/escrow'
import { FLAG_COPY, trustScore } from '../../domain/trust'
import type { Campaign, Profile } from '../../domain/types'
import { formatDate, inr, timeAgo, toPaise } from '../../lib/format'

function ProofForm({ campaign, trancheTitle, trancheAmount }: { campaign: Campaign; trancheTitle: string; trancheAmount: number }) {
  const { run } = useStore()
  const [file, setFile] = useState<File | null>(null)
  const [claimed, setClaimed] = useState(String(trancheAmount / 100))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!file) return
        setBusy(true)
        await run((b) => b.submitProof({ campaignId: campaign.id, file, claimedAmount: toPaise(claimed || 0), note }), 'Proof submitted for review')
        setBusy(false)
      }}
    >
      <p className="text-sm text-ink-2">
        “{trancheTitle}” is fully funded — {inr(trancheAmount)} is waiting in escrow. Upload the fee receipt, demand note or bill
        to release it.
      </p>
      <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line-2 bg-paper px-4 py-8 text-center text-sm hover:border-ink-3">
        <FileUp size={20} className="text-ink-3" />
        {file ? (
          <span>
            <span className="font-medium">{file.name}</span> · {Math.round(file.size / 1024)} KB
          </span>
        ) : (
          <span className="text-ink-2">Choose a PDF or photo of the receipt</span>
        )}
        <input type="file" className="sr-only" accept="application/pdf,image/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <Field label="Amount on the document (₹)">
          <Input inputMode="numeric" className="tabular" value={claimed} onChange={(e) => setClaimed(e.target.value.replace(/[^\d]/g, ''))} />
        </Field>
        <Field label="Note for the verifier">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Stamped receipt from the accounts office" />
        </Field>
      </div>
      <p className="text-xs text-ink-3">
        We fingerprint the file (SHA-256) and check it hasn’t been used before, and that the amount is within 10% of the milestone.
      </p>
      <Button type="submit" disabled={!file || busy}>
        Submit proof
      </Button>
    </form>
  )
}

function UpdateForm({ campaign }: { campaign: Campaign }) {
  const ds = useData()
  const { run } = useStore()
  const [body, setBody] = useState('')
  const [trancheId, setTrancheId] = useState('')
  const tranches = ds.tranches.filter((t) => t.campaignId === campaign.id).sort((a, b) => a.seq - b.seq)
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault()
        const ok = await run((b) => b.postUpdate({ campaignId: campaign.id, body, trancheId: trancheId || null }), 'Update posted')
        if (ok !== undefined) setBody('')
      }}
    >
      <Textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Marks, a project, a thank-you — donors read these." />
      <div className="flex flex-wrap items-center gap-3">
        <Select value={trancheId} onChange={(e) => setTrancheId(e.target.value)} className="max-w-xs">
          <option value="">Not about a specific milestone</option>
          {tranches.map((t) => (
            <option key={t.id} value={t.id}>
              About “{t.title}”
            </option>
          ))}
        </Select>
        <Button type="submit" variant="secondary" disabled={body.trim().length < 10}>
          Post update
        </Button>
      </div>
    </form>
  )
}

export default function StudentDashboard({ me }: { me: Profile }) {
  const ds = useData()
  const { run, toast } = useStore()
  const mine = ds.campaigns.filter((c) => c.studentId === me.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const active = mine.find((c) => c.status === 'active')
  const past = mine.filter((c) => c !== active)

  if (!active) {
    return (
      <>
        <Empty title="No active campaign">
          Split what you need into milestones and start raising.
          <div className="mt-4">
            <ButtonLink to="/start">Start a campaign</ButtonLink>
          </div>
        </Empty>
        {past.length > 0 && (
          <Section title="Past campaigns">
            <ul className="divide-y divide-line">
              {past.map((c) => {
                const s = summarize(ds, c)
                return (
                  <li key={c.id} className="flex items-center gap-4 py-3 text-sm">
                    <Link to={`/c/${c.slug}`} className="flex-1 font-medium hover:underline">
                      {c.title}
                    </Link>
                    <Pill tone={c.status === 'completed' ? 'money' : 'danger'}>{c.status === 'completed' ? 'Completed' : 'Closed'}</Pill>
                    <span className="tabular font-mono">{inr(s.released)} released</span>
                  </li>
                )
              })}
            </ul>
          </Section>
        )}
      </>
    )
  }

  const s = summarize(ds, active)
  const trust = trustScore(ds, active)
  const ready = submittableTranche(s)
  const proofs = ds.proofs.filter((p) => p.campaignId === active.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const pending = proofs.find((p) => p.status === 'pending')
  const url = `${window.location.origin}/c/${active.slug}`

  return (
    <>
      <div className="rounded-lg border border-line bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link to={`/c/${active.slug}`} className="font-serif text-2xl hover:underline">
              {active.title}
            </Link>
            <div className="mt-1 text-sm text-ink-3">Started {formatDate(active.createdAt)}</div>
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              navigator.clipboard?.writeText(url).then(() => toast('Link copied'), () => toast(url))
            }}
          >
            <Copy size={15} /> Copy link
          </Button>
        </div>
        <div className="mt-5">
          <TrancheBar tranches={s.tranches} height={14} />
          <div className="mt-3">
            <TrancheLegend />
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-5 border-t border-line pt-5 sm:grid-cols-5">
          <Stat label="Raised" value={inr(s.raised)} sub={`of ${inr(s.goal)}`} />
          <Stat label="Released" value={inr(s.released)} tone="money" />
          <Stat label="In escrow" value={inr(s.escrow)} tone="escrow" />
          <Stat label="Supporters" value={s.supporters} />
          <Stat label="Trust" value={trust.total} sub={<Link to={`/c/${active.slug}`} className="underline">see breakdown</Link>} />
        </div>
      </div>

      <Section title="Next step">
        {ready ? (
          <ProofForm campaign={active} trancheTitle={ready.title} trancheAmount={ready.amount} />
        ) : pending ? (
          <div className="rounded-lg border border-review/30 bg-review-soft/40 p-5 text-sm">
            Your proof for “{s.tranches.find((t) => t.id === pending.trancheId)?.title}” was submitted {timeAgo(pending.createdAt)} and is
            with a verifier.
            {pending.flags.length > 0 && (
              <div className="mt-2 text-ink-2">
                Automated checks flagged: {pending.flags.map((f) => FLAG_COPY[f].label.toLowerCase()).join(', ')}. The verifier will take a
                closer look.
              </div>
            )}
          </div>
        ) : s.next ? (
          <div className="rounded-lg border border-line bg-surface p-5 text-sm text-ink-2">
            <span className="text-ink">{inr(s.toUnlockNext)}</span> to go before “{s.next.title}” unlocks. Share your page and post an
            update — campaigns with a recent update earn 10 trust points.
          </div>
        ) : null}
      </Section>

      <Section title="Post an update">
        <UpdateForm campaign={active} />
      </Section>

      {proofs.length > 0 && (
        <Section title="Proof history">
          <ul className="divide-y divide-line text-sm">
            {proofs.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
                <span className="font-medium">{s.tranches.find((t) => t.id === p.trancheId)?.title}</span>
                <span className="text-ink-3">{p.fileName}</span>
                <Pill tone={p.status === 'approved' ? 'money' : p.status === 'rejected' ? 'danger' : 'review'}>{p.status}</Pill>
                <span className="ml-auto text-ink-3">{timeAgo(p.createdAt)}</span>
                {p.reviewNote && <div className="w-full text-ink-2">Verifier: “{p.reviewNote}”</div>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Close campaign">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-danger/25 p-5 text-sm">
          <p className="max-w-xl text-ink-2">
            Got another scholarship, or plans changed? Closing refunds the {inr(s.escrow)} still in escrow to your donors and matching
            pools, pro-rata. Money already released stays with your college.
          </p>
          <Button
            variant="danger"
            onClick={() => {
              const reason = prompt('Tell your donors why you’re closing (shown on the ledger):')
              if (reason) void run((b) => b.abandonCampaign({ campaignId: active.id, reason }), 'Campaign closed. Escrow refunded.')
            }}
          >
            Close and refund
          </Button>
        </div>
      </Section>
    </>
  )
}
