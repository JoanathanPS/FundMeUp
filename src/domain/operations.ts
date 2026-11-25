/**
 * State transitions, written as pure functions over a Dataset draft.
 *
 * The sandbox backend runs these directly. The Supabase backend runs the
 * equivalent PL/pgSQL functions in supabase/migrations — same rules, enforced
 * by the database. Tests in operations.test.ts pin the behaviour both must match.
 */
import { submittableTranche, summarize } from './escrow'
import { quoteMatch } from './matching'
import { checkProof } from './trust'
import {
  account,
  type Campaign,
  type Concern,
  type Dataset,
  type Donation,
  type ID,
  type LedgerEntry,
  type LedgerKind,
  type Paise,
  type PayoutTarget,
  type Pledge,
  type Pool,
  type Profile,
  type Proof,
  type Update,
} from './types'

export class DomainError extends Error {}

export interface Ctx {
  now: () => string
  id: () => string
}

export const MIN_GIFT: Paise = 10_00 // ₹10
export const MIN_TRANCHE: Paise = 1_000_00 // ₹1,000
export const MAX_TRANCHES = 8

function must(cond: unknown, message: string): asserts cond {
  if (!cond) throw new DomainError(message)
}

function post(
  ds: Dataset,
  ctx: Ctx,
  kind: LedgerKind,
  legs: { account: string; amount: Paise }[],
  refs: Partial<Pick<LedgerEntry, 'campaignId' | 'trancheId' | 'donationId' | 'poolId'>> & { memo: string },
): ID {
  const txnId = ctx.id()
  const createdAt = ctx.now()
  must(legs.reduce((s, l) => s + l.amount, 0) === 0, 'Ledger transaction does not balance')
  for (const leg of legs) {
    ds.ledger.push({
      id: ctx.id(),
      txnId,
      account: leg.account,
      amount: leg.amount,
      kind,
      campaignId: refs.campaignId ?? null,
      trancheId: refs.trancheId ?? null,
      donationId: refs.donationId ?? null,
      poolId: refs.poolId ?? null,
      memo: refs.memo,
      createdAt,
    })
  }
  return txnId
}

function getCampaign(ds: Dataset, id: ID): Campaign {
  const c = ds.campaigns.find((x) => x.id === id)
  must(c, 'Campaign not found')
  return c
}

export function slugify(title: string, suffix: string): string {
  const base = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)
  return `${base || 'campaign'}-${suffix}`
}

/* ------------------------------------------------------------------ gifts */

export interface DonateInput {
  campaignId: ID
  amount: Paise
  message?: string
  anonymous?: boolean
  guestName?: string
}

export function donate(ds: Dataset, ctx: Ctx, actor: Profile | null, input: DonateInput) {
  const campaign = getCampaign(ds, input.campaignId)
  must(campaign.status === 'active', 'This campaign is no longer accepting gifts')
  must(Number.isInteger(input.amount) && input.amount >= MIN_GIFT, 'The minimum gift is ₹10')
  must(!actor || actor.id !== campaign.studentId, 'You can’t donate to your own campaign')
  const { remaining } = summarize(ds, campaign)
  must(input.amount <= remaining, `This campaign only needs ${remaining / 100} more rupees`)

  // Quote before inserting the gift, so the pool math sees the pre-gift state.
  const quote = quoteMatch(ds, campaign, input.amount, remaining)

  const gift: Donation = {
    id: ctx.id(),
    campaignId: campaign.id,
    donorId: actor?.id ?? null,
    donorName: actor?.displayName ?? (input.guestName?.trim() || 'Guest'),
    amount: input.amount,
    message: (input.message ?? '').trim().slice(0, 280),
    anonymous: !!input.anonymous,
    poolId: null,
    matchOf: null,
    createdAt: ctx.now(),
  }
  ds.donations.push(gift)
  post(
    ds,
    ctx,
    'donation',
    [
      { account: account.external, amount: -gift.amount },
      { account: account.escrow(campaign.id), amount: gift.amount },
    ],
    { campaignId: campaign.id, donationId: gift.id, memo: `Gift from ${gift.anonymous ? 'anonymous' : gift.donorName}` },
  )

  let match: Donation | null = null
  if (quote) {
    match = {
      id: ctx.id(),
      campaignId: campaign.id,
      donorId: quote.pool.sponsorId,
      donorName: quote.pool.name,
      amount: quote.amount,
      message: '',
      anonymous: false,
      poolId: quote.pool.id,
      matchOf: gift.id,
      createdAt: ctx.now(),
    }
    ds.donations.push(match)
    post(
      ds,
      ctx,
      'match',
      [
        { account: account.pool(quote.pool.id), amount: -match.amount },
        { account: account.escrow(campaign.id), amount: match.amount },
      ],
      { campaignId: campaign.id, donationId: match.id, poolId: quote.pool.id, memo: `Matched by ${quote.pool.name}` },
    )
  }
  return { gift, match }
}

/* -------------------------------------------------------------- campaigns */

export interface TrancheInput {
  title: string
  purpose: string
  amount: Paise
  dueDate: string
}

export interface CreateCampaignInput {
  title: string
  summary: string
  story: string
  field: string
  program: string
  yearOfStudy: number
  institutionId: ID
  payoutTo: PayoutTarget
  pledgeForward: boolean
  tranches: TrancheInput[]
}

export function validateCampaignInput(input: CreateCampaignInput): string[] {
  const errors: string[] = []
  if (input.title.trim().length < 8) errors.push('Give your campaign a title of at least 8 characters.')
  if (input.summary.trim().length < 20) errors.push('Write a one-line summary (20+ characters).')
  if (input.story.trim().length < 200) errors.push('Your story should be at least 200 characters.')
  if (!input.institutionId) errors.push('Pick your institution.')
  if (!input.field) errors.push('Pick your field of study.')
  if (input.tranches.length < 1) errors.push('Add at least one milestone.')
  if (input.tranches.length > MAX_TRANCHES) errors.push(`Use at most ${MAX_TRANCHES} milestones.`)
  input.tranches.forEach((t, i) => {
    if (!t.title.trim()) errors.push(`Milestone ${i + 1} needs a title.`)
    if (!Number.isInteger(t.amount) || t.amount < MIN_TRANCHE) errors.push(`Milestone ${i + 1} must be at least ₹1,000.`)
    if (!t.dueDate) errors.push(`Milestone ${i + 1} needs a due date.`)
  })
  return errors
}

export function createCampaign(ds: Dataset, ctx: Ctx, actor: Profile | null, input: CreateCampaignInput) {
  must(actor && actor.role === 'student', 'Only student accounts can start a campaign')
  const errors = validateCampaignInput(input)
  must(errors.length === 0, errors[0])
  must(
    !ds.campaigns.some((c) => c.studentId === actor.id && c.status === 'active'),
    'You already have an active campaign',
  )
  const institution = ds.institutions.find((i) => i.id === input.institutionId)
  must(institution, 'Institution not found')

  const id = ctx.id()
  const campaign: Campaign = {
    id,
    slug: slugify(input.title, id.slice(0, 6)),
    studentId: actor.id,
    institutionId: institution.id,
    title: input.title.trim(),
    summary: input.summary.trim(),
    story: input.story.trim(),
    field: input.field,
    program: input.program.trim(),
    yearOfStudy: input.yearOfStudy,
    city: institution.city,
    state: institution.state,
    status: 'active',
    payoutTo: input.payoutTo,
    emailVerified: !!actor.email && actor.email.toLowerCase().endsWith('@' + institution.emailDomain),
    enrolmentVerified: false,
    pledgeForward: input.pledgeForward,
    createdAt: ctx.now(),
  }
  ds.campaigns.push(campaign)
  input.tranches.forEach((t, i) =>
    ds.tranches.push({
      id: ctx.id(),
      campaignId: id,
      seq: i + 1,
      title: t.title.trim(),
      purpose: t.purpose.trim(),
      amount: t.amount,
      dueDate: t.dueDate,
      status: 'pending',
      releasedAt: null,
    }),
  )
  return campaign
}

export function postUpdate(ds: Dataset, ctx: Ctx, actor: Profile | null, input: { campaignId: ID; body: string; trancheId?: ID | null }) {
  const campaign = getCampaign(ds, input.campaignId)
  must(actor && actor.id === campaign.studentId, 'Only the student can post updates')
  must(input.body.trim().length >= 10, 'Write at least a sentence')
  const update: Update = {
    id: ctx.id(),
    campaignId: campaign.id,
    authorId: actor.id,
    trancheId: input.trancheId ?? null,
    body: input.body.trim().slice(0, 2000),
    createdAt: ctx.now(),
  }
  ds.updates.push(update)
  return update
}

/**
 * Close a campaign early (student withdraws, or a verifier finds fraud).
 * Everything still in escrow goes back pro-rata to whoever put it there:
 * people get refunded to the payment rail, matched money returns to its pool.
 */
export function abandonCampaign(ds: Dataset, ctx: Ctx, actor: Profile | null, input: { campaignId: ID; reason: string }) {
  const campaign = getCampaign(ds, input.campaignId)
  must(actor && (actor.id === campaign.studentId || actor.role === 'verifier'), 'Not allowed')
  must(campaign.status === 'active', 'Campaign is not active')

  const summary = summarize(ds, campaign)
  const escrow = summary.escrow
  const contributions = ds.donations.filter((d) => d.campaignId === campaign.id)
  const raised = contributions.reduce((s, d) => s + d.amount, 0)

  campaign.status = 'abandoned'
  for (const t of ds.tranches) if (t.campaignId === campaign.id && t.status === 'pending') t.status = 'refunded'
  for (const p of ds.proofs) {
    if (p.campaignId === campaign.id && p.status === 'pending') {
      p.status = 'rejected'
      p.reviewNote = 'Campaign closed'
      p.reviewedAt = ctx.now()
    }
  }

  if (escrow <= 0 || raised <= 0) return { refunded: 0 }

  // floor(escrow × share) per contribution; the rounding remainder goes to
  // the largest contribution so the escrow account lands exactly on zero.
  const shares = contributions.map((d) => ({
    d,
    amount: Number((BigInt(escrow) * BigInt(d.amount)) / BigInt(raised)),
  }))
  const remainder = escrow - shares.reduce((s, x) => s + x.amount, 0)
  if (remainder) shares.reduce((a, b) => (b.d.amount > a.d.amount ? b : a)).amount += remainder

  for (const { d, amount } of shares) {
    if (amount <= 0) continue
    post(
      ds,
      ctx,
      'refund',
      [
        { account: account.escrow(campaign.id), amount: -amount },
        { account: d.poolId ? account.pool(d.poolId) : account.external, amount },
      ],
      {
        campaignId: campaign.id,
        donationId: d.id,
        poolId: d.poolId,
        memo: `Refund (${input.reason.trim() || 'campaign closed'})`,
      },
    )
  }
  return { refunded: escrow }
}

/* ----------------------------------------------------------------- proofs */

export interface SubmitProofInput {
  campaignId: ID
  fileName: string
  fileHash: string
  fileSize: number
  mimeType: string
  fileRef: string | null
  claimedAmount: Paise
  note: string
}

export function submitProof(ds: Dataset, ctx: Ctx, actor: Profile | null, input: SubmitProofInput) {
  const campaign = getCampaign(ds, input.campaignId)
  must(actor && actor.id === campaign.studentId, 'Only the student can submit proof')
  must(campaign.status === 'active', 'Campaign is not active')
  const tranche = submittableTranche(summarize(ds, campaign))
  must(tranche, 'No milestone is ready for proof yet — it must be fully funded first')

  const proof: Proof = {
    id: ctx.id(),
    trancheId: tranche.id,
    campaignId: campaign.id,
    submittedBy: actor.id,
    fileName: input.fileName,
    fileHash: input.fileHash,
    fileSize: input.fileSize,
    mimeType: input.mimeType,
    fileRef: input.fileRef,
    claimedAmount: input.claimedAmount,
    note: input.note.trim().slice(0, 1000),
    flags: checkProof(ds, { ...input, trancheAmount: tranche.amount }),
    status: 'pending',
    reviewerId: null,
    reviewNote: '',
    createdAt: ctx.now(),
    reviewedAt: null,
  }
  ds.proofs.push(proof)
  return proof
}

export function reviewProof(ds: Dataset, ctx: Ctx, actor: Profile | null, input: { proofId: ID; approve: boolean; note: string }) {
  must(actor && actor.role === 'verifier', 'Only verifiers can review proofs')
  const proof = ds.proofs.find((p) => p.id === input.proofId)
  must(proof, 'Proof not found')
  must(proof.status === 'pending', 'This proof was already reviewed')
  const campaign = getCampaign(ds, proof.campaignId)
  must(campaign.status === 'active', 'Campaign is not active')
  must(input.approve || input.note.trim().length > 0, 'Tell the student why it was rejected')

  proof.status = input.approve ? 'approved' : 'rejected'
  proof.reviewerId = actor.id
  proof.reviewNote = input.note.trim()
  proof.reviewedAt = ctx.now()
  if (!input.approve) return { released: 0, pledged: 0 }

  const tranche = ds.tranches.find((t) => t.id === proof.trancheId)!
  const summary = summarize(ds, campaign)
  must(summary.escrow >= tranche.amount, 'Escrow does not cover this milestone')

  tranche.status = 'released'
  tranche.releasedAt = ctx.now()
  post(
    ds,
    ctx,
    'release',
    [
      { account: account.escrow(campaign.id), amount: -tranche.amount },
      { account: account.payout(campaign.id), amount: tranche.amount },
    ],
    { campaignId: campaign.id, trancheId: tranche.id, memo: `Released “${tranche.title}”` },
  )
  if (ds.tranches.filter((t) => t.campaignId === campaign.id).every((t) => t.status === 'released')) {
    campaign.status = 'completed'
    return { released: tranche.amount, pledged: 0 }
  }
  return { released: tranche.amount, pledged: firePledges(ds, ctx, campaign) }
}

export function verifyEnrolment(ds: Dataset, _ctx: Ctx, actor: Profile | null, input: { campaignId: ID }) {
  must(actor && actor.role === 'verifier', 'Only verifiers can do this')
  getCampaign(ds, input.campaignId).enrolmentVerified = true
}

/* ------------------------------------------------------------------ pools */

export interface CreatePoolInput {
  name: string
  description: string
  budget: Paise
  ratio: number
  capPerCampaign: Paise
  fields: string[]
  states: string[]
}

export function createPool(ds: Dataset, ctx: Ctx, actor: Profile | null, input: CreatePoolInput) {
  must(actor && actor.role === 'donor', 'Sign in as a donor to sponsor a pool')
  must(input.name.trim().length >= 4, 'Name the pool')
  must(Number.isInteger(input.budget) && input.budget >= 1_000_00, 'Pools start at ₹1,000')
  must(input.ratio > 0 && input.ratio <= 3, 'Match ratio must be between 0 and 3')
  must(input.capPerCampaign > 0 && input.capPerCampaign <= input.budget, 'Per-campaign cap must be within the budget')
  const pool: Pool = {
    id: ctx.id(),
    sponsorId: actor.id,
    name: input.name.trim(),
    description: input.description.trim(),
    budget: input.budget,
    ratio: input.ratio,
    capPerCampaign: input.capPerCampaign,
    fields: input.fields,
    states: input.states,
    active: true,
    createdAt: ctx.now(),
  }
  ds.pools.push(pool)
  post(
    ds,
    ctx,
    'pool_funding',
    [
      { account: account.external, amount: -pool.budget },
      { account: account.pool(pool.id), amount: pool.budget },
    ],
    { poolId: pool.id, memo: `${actor.displayName} funded “${pool.name}”` },
  )
  return pool
}

/* --------------------------------------------------------------- profiles */

export function updateProfile(
  ds: Dataset,
  _ctx: Ctx,
  actor: Profile | null,
  patch: Partial<Pick<Profile, 'displayName' | 'bio' | 'interests' | 'city' | 'state'>>,
) {
  must(actor, 'Sign in first')
  const p = ds.profiles.find((x) => x.id === actor.id)
  must(p, 'Profile not found')
  Object.assign(p, patch)
  return p
}

/* ---------------------------------------------------------------- pledges */

export const MIN_PLEDGE: Paise = 100_00 // ₹100

export function createPledge(ds: Dataset, ctx: Ctx, actor: Profile | null, input: { campaignId: ID; amountPerMilestone: Paise }) {
  must(actor && actor.role === 'donor', 'Sign in as a donor to pledge')
  const campaign = getCampaign(ds, input.campaignId)
  must(campaign.status === 'active', 'Campaign is not active')
  must(Number.isInteger(input.amountPerMilestone) && input.amountPerMilestone >= MIN_PLEDGE, 'Pledges start at ₹100 per milestone')
  // One live pledge per donor per campaign: a new one replaces the old.
  for (const p of ds.pledges) if (p.campaignId === campaign.id && p.donorId === actor.id) p.active = false
  const pledge: Pledge = {
    id: ctx.id(),
    campaignId: campaign.id,
    donorId: actor.id,
    amountPerMilestone: input.amountPerMilestone,
    active: true,
    createdAt: ctx.now(),
  }
  ds.pledges.push(pledge)
  return pledge
}

export function cancelPledge(ds: Dataset, _ctx: Ctx, actor: Profile | null, input: { pledgeId: ID }) {
  const pledge = ds.pledges.find((p) => p.id === input.pledgeId)
  must(pledge && actor && pledge.donorId === actor.id, 'Pledge not found')
  pledge.active = false
}

/**
 * Called right after a milestone is released: every active pledge gives its
 * amount (capped at what the campaign still needs). Pledged gifts are normal
 * gifts — they go into escrow and can be matched by pools.
 */
function firePledges(ds: Dataset, ctx: Ctx, campaign: Campaign): Paise {
  let total = 0
  const pledges = ds.pledges
    .filter((p) => p.active && p.campaignId === campaign.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  for (const pledge of pledges) {
    const remaining = summarize(ds, campaign).remaining
    if (remaining < MIN_GIFT) break
    const donor = ds.profiles.find((p) => p.id === pledge.donorId) ?? null
    const amount = Math.min(pledge.amountPerMilestone, remaining)
    donate(ds, ctx, donor, { campaignId: campaign.id, amount, message: 'Milestone pledge — given automatically on unlock' })
    total += amount
  }
  return total
}

/* --------------------------------------------------------------- concerns */

export function raiseConcern(ds: Dataset, ctx: Ctx, actor: Profile | null, input: { campaignId: ID; trancheId?: ID | null; body: string }) {
  const campaign = getCampaign(ds, input.campaignId)
  must(actor, 'Sign in first')
  must(
    ds.donations.some((d) => d.campaignId === campaign.id && d.donorId === actor.id && !d.poolId),
    'Only people who gave to this campaign can raise a concern',
  )
  must(input.body.trim().length >= 20, 'Describe the concern in a sentence or two')
  must(
    !ds.concerns.some((c) => c.campaignId === campaign.id && c.raisedBy === actor.id && c.status === 'open'),
    'You already have an open concern on this campaign',
  )
  const concern: Concern = {
    id: ctx.id(),
    campaignId: campaign.id,
    trancheId: input.trancheId ?? null,
    raisedBy: actor.id,
    body: input.body.trim().slice(0, 1000),
    status: 'open',
    resolution: '',
    resolvedBy: null,
    createdAt: ctx.now(),
    resolvedAt: null,
  }
  ds.concerns.push(concern)
  return concern
}

export function resolveConcern(
  ds: Dataset,
  ctx: Ctx,
  actor: Profile | null,
  input: { concernId: ID; outcome: 'dismissed' | 'upheld'; note: string },
) {
  must(actor && actor.role === 'verifier', 'Only verifiers can resolve concerns')
  const concern = ds.concerns.find((c) => c.id === input.concernId)
  must(concern, 'Concern not found')
  must(concern.status === 'open', 'Already resolved')
  must(input.note.trim().length > 0, 'Explain the decision publicly')
  concern.status = input.outcome
  concern.resolution = input.note.trim()
  concern.resolvedBy = actor.id
  concern.resolvedAt = ctx.now()
  return concern
}
