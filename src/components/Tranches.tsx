import { Check, Clock, Lock, RotateCcw, Unlock } from 'lucide-react'
import type { TrancheState, TrancheView } from '../domain/escrow'
import { daysUntil, formatDate, inr } from '../lib/format'
import { cx, Pill } from './ui'

const fill: Record<TrancheState, string> = {
  released: 'bg-money',
  ready: 'bg-escrow',
  in_review: 'hatch',
  funding: 'bg-escrow',
  locked: 'bg-escrow',
  refunded: 'bg-danger/40',
}

export const STATE_COPY: Record<TrancheState, { label: string; tone: 'money' | 'escrow' | 'review' | 'neutral' | 'danger' }> = {
  released: { label: 'Released', tone: 'money' },
  ready: { label: 'Funded · awaiting proof', tone: 'escrow' },
  in_review: { label: 'Proof in review', tone: 'review' },
  funding: { label: 'Funding now', tone: 'escrow' },
  locked: { label: 'Locked', tone: 'neutral' },
  refunded: { label: 'Refunded', tone: 'danger' },
}

/**
 * The product's core visual: one segment per milestone, width proportional to
 * its amount, filled by money raised, coloured by where that money is.
 */
export function TrancheBar({ tranches, height = 10, className }: { tranches: TrancheView[]; height?: number; className?: string }) {
  const total = tranches.reduce((s, t) => s + t.amount, 0) || 1
  return (
    <div
      className={cx('flex w-full gap-[3px]', className)}
      role="img"
      aria-label={tranches.map((t) => `${t.title}: ${STATE_COPY[t.state].label}`).join('; ')}
    >
      {tranches.map((t) => (
        <div
          key={t.id}
          className="relative overflow-hidden rounded-[3px] bg-line"
          style={{ width: `${(t.amount / total) * 100}%`, height }}
          title={`${t.title} — ${inr(t.covered)} of ${inr(t.amount)} · ${STATE_COPY[t.state].label}`}
        >
          <div
            className={cx('absolute inset-y-0 left-0', fill[t.state], t.state === 'funding' && 'opacity-80')}
            style={{ width: `${t.state === 'released' || t.state === 'refunded' ? 100 : t.progress * 100}%` }}
          />
        </div>
      ))}
    </div>
  )
}

export function TrancheLegend() {
  const items: [string, string][] = [
    ['bg-money', 'Released'],
    ['bg-escrow', 'In escrow'],
    ['hatch', 'In review'],
    ['bg-line', 'Still needed'],
  ]
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3">
      {items.map(([c, l]) => (
        <span key={l} className="inline-flex items-center gap-1.5">
          <span className={cx('inline-block h-2.5 w-2.5 rounded-sm', c)} />
          {l}
        </span>
      ))}
    </div>
  )
}

const icon: Record<TrancheState, typeof Check> = {
  released: Check,
  ready: Unlock,
  in_review: Clock,
  funding: Unlock,
  locked: Lock,
  refunded: RotateCcw,
}

/** Vertical milestone timeline for the campaign page. */
export function TrancheTimeline({ tranches }: { tranches: TrancheView[] }) {
  return (
    <ol className="relative">
      {tranches.map((t, i) => {
        const Icon = icon[t.state]
        const due = daysUntil(t.dueDate)
        const last = i === tranches.length - 1
        return (
          <li key={t.id} className="relative flex gap-4 pb-7">
            {!last && <span className="absolute left-[15px] top-8 h-[calc(100%-2rem)] w-px bg-line-2" aria-hidden />}
            <span
              className={cx(
                'relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border',
                t.state === 'released' && 'border-money bg-money text-paper',
                (t.state === 'ready' || t.state === 'funding') && 'border-escrow bg-escrow-soft text-escrow',
                t.state === 'in_review' && 'border-review bg-review-soft text-review',
                t.state === 'locked' && 'border-line-2 bg-surface text-ink-3',
                t.state === 'refunded' && 'border-danger/50 bg-danger-soft text-danger',
              )}
            >
              <Icon size={15} strokeWidth={2} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <div className="font-medium">
                  <span className="mr-2 text-ink-3 tabular">{String(t.seq).padStart(2, '0')}</span>
                  {t.title}
                </div>
                <div className="tabular font-mono text-sm">{inr(t.amount)}</div>
              </div>
              {t.purpose && <div className="mt-0.5 text-sm text-ink-2">{t.purpose}</div>}
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-3">
                <Pill tone={STATE_COPY[t.state].tone}>{STATE_COPY[t.state].label}</Pill>
                {t.state === 'released' && t.releasedAt && <span>on {formatDate(t.releasedAt)}</span>}
                {t.state === 'funding' && (
                  <span className="tabular">
                    {inr(t.covered)} of {inr(t.amount)} · {inr(t.amount - t.covered)} to unlock
                  </span>
                )}
                {t.state !== 'released' && t.state !== 'refunded' && (
                  <span>{due >= 0 ? `due in ${due} days` : `was due ${formatDate(t.dueDate)}`}</span>
                )}
              </div>
              {t.state === 'funding' && (
                <div className="mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded bg-line">
                  <div className="h-full bg-escrow" style={{ width: `${t.progress * 100}%` }} />
                </div>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
