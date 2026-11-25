import { BadgeCheck, Building2, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { CampaignSummary } from '../domain/escrow'
import { poolCovers } from '../domain/matching'
import { summarizePool } from '../domain/escrow'
import { trustScore } from '../domain/trust'
import type { Campaign, Dataset } from '../domain/types'
import { inr, inrShort } from '../lib/format'
import { TrancheBar } from './Tranches'
import { Avatar, Pill } from './ui'

export function CampaignCard({ ds, campaign, summary, reasons }: { ds: Dataset; campaign: Campaign; summary: CampaignSummary; reasons?: string[] }) {
  const student = ds.profiles.find((p) => p.id === campaign.studentId)
  const institution = ds.institutions.find((i) => i.id === campaign.institutionId)
  const trust = trustScore(ds, campaign)
  const matched =
    campaign.status === 'active' && ds.pools.some((p) => poolCovers(p, campaign) && summarizePool(ds, p.id).available > 0)

  return (
    <Link
      to={`/c/${campaign.slug}`}
      className="group flex flex-col rounded-lg border border-line bg-surface p-5 transition-colors hover:border-ink-3"
    >
      <div className="flex items-center gap-3">
        {student && <Avatar profile={student} />}
        <div className="min-w-0 text-sm">
          <div className="truncate font-medium">{student?.displayName}</div>
          <div className="truncate text-ink-3">
            {campaign.program} · {institution?.city}
          </div>
        </div>
        <div className="ml-auto text-right">
          <div className="tabular font-serif text-lg leading-none">{trust.total}</div>
          <div className="text-[10px] uppercase tracking-wider text-ink-3">trust</div>
        </div>
      </div>

      <h3 className="mt-4 font-serif text-xl leading-snug group-hover:underline group-hover:decoration-line-2 group-hover:underline-offset-4">
        {campaign.title}
      </h3>
      <p className="mt-1.5 line-clamp-2 text-sm text-ink-2">{campaign.summary}</p>

      <div className="mt-auto pt-5">
        <TrancheBar tranches={summary.tranches} />
        <div className="mt-2.5 flex items-baseline justify-between text-sm">
          <span className="tabular">
            <span className="font-medium">{inr(summary.raised)}</span>
            <span className="text-ink-3"> of {inrShort(summary.goal)}</span>
          </span>
          <span className="text-ink-3">
            {summary.tranches.filter((t) => t.state === 'released').length}/{summary.tranches.length} released
          </span>
        </div>
        {campaign.status === 'active' && summary.next && summary.toUnlockNext > 0 && (
          <div className="mt-1 text-xs text-ink-3">
            {inr(summary.toUnlockNext)} to unlock “{summary.next.title}”
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {campaign.status === 'completed' && <Pill tone="money">Completed</Pill>}
          {campaign.status === 'abandoned' && <Pill tone="danger">Closed · refunded</Pill>}
          {matched && (
            <Pill tone="review">
              <Sparkles size={12} /> Gifts matched
            </Pill>
          )}
          {campaign.payoutTo === 'institution' && (
            <Pill>
              <Building2 size={12} /> Paid to college
            </Pill>
          )}
          {campaign.enrolmentVerified && (
            <Pill tone="money">
              <BadgeCheck size={12} /> Enrolment checked
            </Pill>
          )}
        </div>
        {reasons && reasons.length > 0 && (
          <ul className="mt-3 space-y-0.5 border-t border-line pt-3 text-xs text-ink-2">
            {reasons.slice(0, 3).map((r) => (
              <li key={r}>· {r}</li>
            ))}
          </ul>
        )}
      </div>
    </Link>
  )
}
