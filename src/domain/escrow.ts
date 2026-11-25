import { account, type Campaign, type Dataset, type ID, type LedgerEntry, type Paise, type Tranche } from './types'

/** Sum of all legs posted to an account. */
export function balance(ledger: LedgerEntry[], acct: string): Paise {
  let sum = 0
  for (const e of ledger) if (e.account === acct) sum += e.amount
  return sum
}

/** Invariant check: every transaction's legs sum to zero. Returns offending txn ids. */
export function unbalancedTxns(ledger: LedgerEntry[]): ID[] {
  const totals = new Map<ID, number>()
  for (const e of ledger) totals.set(e.txnId, (totals.get(e.txnId) ?? 0) + e.amount)
  return [...totals].filter(([, v]) => v !== 0).map(([k]) => k)
}

/**
 * The view state of a tranche. Only `released`/`refunded` are stored; the rest
 * are derived from how much has been raised, so the UI can never disagree with
 * the ledger.
 *
 *   locked     earlier tranches still need funding
 *   funding    this is the tranche currently being filled
 *   ready      fully covered by escrow, waiting for the student's proof
 *   in_review  proof submitted, waiting for a verifier
 *   released   paid out
 *   refunded   campaign abandoned before this tranche was released
 */
export type TrancheState = 'locked' | 'funding' | 'ready' | 'in_review' | 'released' | 'refunded'

export interface TrancheView extends Tranche {
  state: TrancheState
  /** how much of this tranche's amount is covered by money raised so far */
  covered: Paise
  /** convenience: covered / amount in [0, 1] */
  progress: number
}

export interface CampaignSummary {
  goal: Paise
  raised: Paise
  /** money a donor gave directly (excludes pool matches) */
  raisedDirect: Paise
  matched: Paise
  released: Paise
  refunded: Paise
  escrow: Paise
  supporters: number
  tranches: TrancheView[]
  /** the next tranche a student or donor should care about */
  next: TrancheView | null
  /** amount still needed to unlock `next` (0 if it's already ready) */
  toUnlockNext: Paise
  /** money a new donation can still accept */
  remaining: Paise
}

export function summarize(ds: Dataset, campaign: Campaign): CampaignSummary {
  const tranches = ds.tranches.filter((t) => t.campaignId === campaign.id).sort((a, b) => a.seq - b.seq)
  const donations = ds.donations.filter((d) => d.campaignId === campaign.id)
  const ledger = ds.ledger.filter((e) => e.campaignId === campaign.id)
  const escrowAcct = account.escrow(campaign.id)

  let raised = 0
  let refunded = 0
  for (const e of ledger) {
    if (e.account !== escrowAcct) continue
    if (e.kind === 'donation' || e.kind === 'match') raised += e.amount
    if (e.kind === 'refund') refunded -= e.amount
  }
  const released = balance(ledger, account.payout(campaign.id))
  const escrow = balance(ledger, escrowAcct)
  const matched = donations.filter((d) => d.poolId).reduce((s, d) => s + d.amount, 0)

  const pendingProofTranches = new Set(
    ds.proofs.filter((p) => p.campaignId === campaign.id && p.status === 'pending').map((p) => p.trancheId),
  )

  // Walk tranches in order: each one is covered by whatever raised money is
  // left after the tranches before it.
  let pool = raised
  let foundFrontier = false
  const views: TrancheView[] = tranches.map((t) => {
    const covered = Math.max(0, Math.min(t.amount, pool))
    pool -= t.amount
    let state: TrancheState
    if (t.status === 'released') state = 'released'
    else if (t.status === 'refunded') state = 'refunded'
    else if (covered >= t.amount) state = pendingProofTranches.has(t.id) ? 'in_review' : 'ready'
    else if (!foundFrontier) {
      state = 'funding'
      foundFrontier = true
    } else state = 'locked'
    return { ...t, state, covered, progress: t.amount ? covered / t.amount : 0 }
  })

  const goal = tranches.reduce((s, t) => s + t.amount, 0)
  const next = views.find((v) => v.state !== 'released' && v.state !== 'refunded') ?? null
  const toUnlockNext = next ? next.amount - next.covered : 0
  const supporters = new Set(donations.filter((d) => !d.poolId).map((d) => d.donorId ?? `guest:${d.id}`)).size

  return {
    goal,
    raised,
    raisedDirect: raised - matched,
    matched,
    released,
    refunded,
    escrow,
    supporters,
    tranches: views,
    next,
    toUnlockNext,
    remaining: campaign.status === 'active' ? Math.max(0, goal - raised) : 0,
  }
}

/**
 * Which tranche the student may submit proof for right now, if any.
 * Tranches are strictly sequential and must be fully funded first.
 */
export function submittableTranche(summary: CampaignSummary): TrancheView | null {
  const next = summary.next
  return next && next.state === 'ready' ? next : null
}

export interface PoolSummary {
  budget: Paise
  available: Paise
  spent: Paise
  campaignsMatched: number
}

export function summarizePool(ds: Dataset, poolId: ID): PoolSummary {
  const pool = ds.pools.find((p) => p.id === poolId)
  const available = balance(ds.ledger, account.pool(poolId))
  const matches = ds.donations.filter((d) => d.poolId === poolId)
  return {
    budget: pool?.budget ?? 0,
    available,
    spent: (pool?.budget ?? 0) - available,
    campaignsMatched: new Set(matches.map((m) => m.campaignId)).size,
  }
}

/** Platform-wide numbers for the landing page and public ledger. */
export function platformTotals(ds: Dataset) {
  let raised = 0
  let released = 0
  let refunded = 0
  let escrow = 0
  for (const e of ds.ledger) {
    if (e.account.startsWith('escrow:')) {
      escrow += e.amount
      if (e.kind === 'donation' || e.kind === 'match') raised += e.amount
      if (e.kind === 'refund') refunded -= e.amount
    }
    if (e.account.startsWith('payout:')) released += e.amount
  }
  return {
    raised,
    released,
    refunded,
    escrow,
    students: new Set(ds.campaigns.map((c) => c.studentId)).size,
    milestonesVerified: ds.tranches.filter((t) => t.status === 'released').length,
    donors: new Set(ds.donations.filter((d) => !d.poolId).map((d) => d.donorId ?? d.id)).size,
  }
}
