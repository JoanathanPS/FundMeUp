import { AlertTriangle, ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ConcernList } from '../../components/PledgesAndConcerns'
import { Button, Empty, Input, Pill, Section, cx } from '../../components/ui'
import { useData, useStore } from '../../data/store'
import { FLAG_COPY, proofRisk } from '../../domain/trust'
import type { Proof } from '../../domain/types'
import { inr, timeAgo } from '../../lib/format'

const riskOrder = { high: 0, medium: 1, low: 2 } as const

function ProofCard({ proof }: { proof: Proof }) {
  const ds = useData()
  const { run, backend, toast } = useStore()
  const [note, setNote] = useState('')
  const campaign = ds.campaigns.find((c) => c.id === proof.campaignId)!
  const tranche = ds.tranches.find((t) => t.id === proof.trancheId)!
  const student = ds.profiles.find((p) => p.id === proof.submittedBy)
  const institution = ds.institutions.find((i) => i.id === campaign.institutionId)
  const risk = proofRisk(proof.flags)
  const diff = proof.claimedAmount - tranche.amount
  const duplicateOf = proof.flags.includes('duplicate_file')
    ? ds.proofs.find((p) => p.fileHash === proof.fileHash && p.id !== proof.id)
    : undefined

  return (
    <li className={cx('rounded-lg border bg-surface p-5', risk === 'high' ? 'border-danger/50' : 'border-line')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-sm text-ink-3">
            {student?.displayName} · {institution?.name} · {timeAgo(proof.createdAt)}
          </div>
          <Link to={`/c/${campaign.slug}`} className="mt-1 block font-serif text-lg hover:underline">
            {tranche.title}
          </Link>
        </div>
        <Pill tone={risk === 'high' ? 'danger' : risk === 'medium' ? 'review' : 'money'}>
          {risk === 'low' ? 'No flags' : `${risk} risk`}
        </Pill>
      </div>

      <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-ink-3">Milestone amount</dt>
          <dd className="tabular font-mono">{inr(tranche.amount)}</dd>
        </div>
        <div>
          <dt className="text-ink-3">On the document</dt>
          <dd className={cx('tabular font-mono', Math.abs(diff) > tranche.amount * 0.1 && 'text-review')}>
            {inr(proof.claimedAmount)} {diff !== 0 && <span className="text-xs text-ink-3">({diff > 0 ? '+' : '−'}{inr(Math.abs(diff))})</span>}
          </dd>
        </div>
        <div>
          <dt className="text-ink-3">Pays</dt>
          <dd>{campaign.payoutTo === 'institution' ? institution?.name : 'Student directly'}</dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md bg-paper p-3 text-sm">
        <span className="font-medium">{proof.fileName}</span>
        <span className="text-ink-3">{Math.round(proof.fileSize / 1024)} KB · {proof.mimeType}</span>
        <span className="font-mono text-xs text-ink-3" title={proof.fileHash}>
          sha256 {proof.fileHash.slice(0, 12)}…
        </span>
        <button
          className="ml-auto inline-flex items-center gap-1 text-ink underline decoration-line-2 underline-offset-2"
          onClick={async () => {
            const url = await backend.proofFileUrl(proof)
            if (url) window.open(url, '_blank', 'noopener')
            else toast('No file attached to this seeded proof', 'error')
          }}
        >
          Open <ExternalLink size={13} />
        </button>
      </div>
      {proof.note && <p className="mt-3 text-sm text-ink-2">Student’s note: “{proof.note}”</p>}

      {proof.flags.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {proof.flags.map((f) => (
            <li key={f} className={cx('flex gap-2 text-sm', FLAG_COPY[f].severity === 'high' ? 'text-danger' : 'text-review')}>
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span>
                <span className="font-medium">{FLAG_COPY[f].label}.</span> {FLAG_COPY[f].detail}
                {f === 'duplicate_file' && duplicateOf && (
                  <> First seen on {ds.campaigns.find((c) => c.id === duplicateOf.campaignId)?.title ?? 'another campaign'}.</>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note to the student (required to reject)" className="min-w-[14rem] flex-1" />
        <Button
          onClick={() => run((b) => b.reviewProof({ proofId: proof.id, approve: true, note }), `Released ${inr(tranche.amount)}`)}
        >
          Approve & release {inr(tranche.amount)}
        </Button>
        <Button
          variant="danger"
          disabled={!note.trim()}
          onClick={() => run((b) => b.reviewProof({ proofId: proof.id, approve: false, note }), 'Sent back to the student')}
        >
          Reject
        </Button>
      </div>
    </li>
  )
}

export default function VerifierDashboard() {
  const ds = useData()
  const { run } = useStore()
  const queue = ds.proofs
    .filter((p) => p.status === 'pending')
    .sort((a, b) => riskOrder[proofRisk(a.flags)] - riskOrder[proofRisk(b.flags)] || a.createdAt.localeCompare(b.createdAt))
  const enrolment = ds.campaigns.filter((c) => c.status === 'active' && !c.enrolmentVerified)
  const recent = ds.proofs
    .filter((p) => p.status !== 'pending' && p.reviewedAt)
    .sort((a, b) => b.reviewedAt!.localeCompare(a.reviewedAt!))
    .slice(0, 8)

  return (
    <>
      <Section title={`Proof queue (${queue.length})`} className="!mt-0">
        <p className="-mt-1 mb-4 text-sm text-ink-2">Highest risk first, then oldest. Approving moves the milestone amount from escrow to payout.</p>
        {queue.length === 0 ? (
          <Empty title="Queue is clear">New proofs appear here as soon as students submit them.</Empty>
        ) : (
          <ul className="space-y-4">
            {queue.map((p) => (
              <ProofCard key={p.id} proof={p} />
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Open concerns (${ds.concerns.filter((c) => c.status === 'open').length})`}>
        <p className="-mt-1 mb-4 text-sm text-ink-2">Donor questions and flags. Your answer is published on the campaign page.</p>
        {ds.concerns.some((c) => c.status === 'open') ? (
          <ConcernList ds={ds} concerns={ds.concerns.filter((c) => c.status === 'open').sort((a, b) => a.createdAt.localeCompare(b.createdAt))} resolvable />
        ) : (
          <Empty title="No open concerns" />
        )}
      </Section>

      <Section title={`Enrolment checks (${enrolment.length})`}>
        {enrolment.length === 0 ? (
          <Empty title="All active campaigns are checked" />
        ) : (
          <ul className="divide-y divide-line">
            {enrolment
              .sort((a, b) => Number(a.emailVerified) - Number(b.emailVerified))
              .map((c) => {
                const st = ds.profiles.find((p) => p.id === c.studentId)
                const inst = ds.institutions.find((i) => i.id === c.institutionId)
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                    <Link to={`/c/${c.slug}`} className="flex-1 hover:underline">
                      <span className="font-medium">{st?.displayName}</span> <span className="text-ink-3">· {inst?.name}</span>
                    </Link>
                    {c.emailVerified ? <Pill tone="money">College email</Pill> : <Pill tone="review">No college email</Pill>}
                    <Button variant="secondary" className="h-8" onClick={() => run((b) => b.verifyEnrolment(c.id), 'Enrolment checked')}>
                      Mark checked
                    </Button>
                  </li>
                )
              })}
          </ul>
        )}
      </Section>

      <Section title="Recent decisions">
        <ul className="divide-y divide-line text-sm">
          {recent.map((p) => {
            const t = ds.tranches.find((x) => x.id === p.trancheId)
            const c = ds.campaigns.find((x) => x.id === p.campaignId)
            return (
              <li key={p.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2.5">
                <Pill tone={p.status === 'approved' ? 'money' : 'danger'}>{p.status}</Pill>
                <Link to={`/c/${c?.slug}`} className="hover:underline">
                  {t?.title}
                </Link>
                <span className="text-ink-3">{p.reviewNote}</span>
                <span className="ml-auto text-ink-3">{timeAgo(p.reviewedAt!)}</span>
              </li>
            )
          })}
        </ul>
      </Section>
    </>
  )
}
