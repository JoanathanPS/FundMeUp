import { describe, expect, it } from 'vitest'
import { buildSeed, deterministicIds } from '../data/seed'
import { balance, summarize, summarizePool, unbalancedTxns } from './escrow'
import { quoteMatch, recommend } from './matching'
import {
  abandonCampaign,
  cancelPledge,
  createPledge,
  createPool,
  donate,
  DomainError,
  raiseConcern,
  resolveConcern,
  reviewProof,
  submitProof,
  type Ctx,
} from './operations'
import { checkProof, trustScore } from './trust'
import { account, type Dataset } from './types'

const NOW = new Date('2026-11-25T12:00:00Z')
const seed = () => buildSeed(NOW)
const ctx = (): Ctx => ({ now: () => NOW.toISOString(), id: deterministicIds(1) })
const bySlug = (ds: Dataset, prefix: string) => ds.campaigns.find((c) => c.slug.startsWith(prefix))!
const who = (ds: Dataset, name: string) => ds.profiles.find((p) => p.displayName === name)!

describe('ledger', () => {
  it('every seeded transaction balances to zero', () => {
    const ds = seed()
    expect(ds.ledger.length).toBeGreaterThan(40)
    expect(unbalancedTxns(ds.ledger)).toEqual([])
    expect(ds.ledger.reduce((s, e) => s + e.amount, 0)).toBe(0)
  })

  it('escrow = raised − released − refunded for every campaign', () => {
    const ds = seed()
    for (const c of ds.campaigns) {
      const s = summarize(ds, c)
      expect(s.escrow).toBe(s.raised - s.released - s.refunded)
      expect(s.escrow).toBeGreaterThanOrEqual(0)
      expect(s.raised).toBeLessThanOrEqual(s.goal)
    }
  })
})

describe('tranches', () => {
  it('derives states sequentially from money raised', () => {
    const ds = seed()
    const s = summarize(ds, bySlug(ds, 'finishing-my-cs'))
    expect(s.tranches.map((t) => t.state)).toEqual(['released', 'in_review', 'funding', 'locked'])
    const lakshmi = summarize(ds, bySlug(ds, 'mechanical'))
    expect(lakshmi.tranches[0].state).toBe('funding')
    expect(lakshmi.toUnlockNext).toBe(6_000_00)
  })

  it('refuses proof before the tranche is fully funded', () => {
    const ds = seed()
    const c = bySlug(ds, 'mechanical')
    const student = ds.profiles.find((p) => p.id === c.studentId)!
    expect(() =>
      submitProof(ds, ctx(), student, { campaignId: c.id, fileName: 'x.pdf', fileHash: 'h', fileSize: 50_000, mimeType: 'application/pdf', fileRef: null, claimedAmount: 38_000_00, note: '' }),
    ).toThrow(DomainError)
  })

  it('approving a proof moves exactly the tranche amount from escrow to payout', () => {
    const ds = seed()
    const c = bySlug(ds, 'finishing-my-cs')
    const before = summarize(ds, c)
    const proof = ds.proofs.find((p) => p.campaignId === c.id && p.status === 'pending')!
    reviewProof(ds, ctx(), who(ds, 'Dr. Asha Varghese'), { proofId: proof.id, approve: true, note: '' })
    const after = summarize(ds, c)
    expect(after.released - before.released).toBe(42_000_00)
    // Meera’s ₹2,000 milestone pledge refills escrow straight after the release
    expect(before.escrow - after.escrow).toBe(42_000_00 - 2_000_00)
    expect(after.tranches[1].state).toBe('released')
    expect(after.tranches[2].state).toBe('funding')
  })

  it('only verifiers can review, and rejections need a reason', () => {
    const ds = seed()
    const proof = ds.proofs.find((p) => p.status === 'pending')!
    expect(() => reviewProof(ds, ctx(), who(ds, 'Meera Iyer'), { proofId: proof.id, approve: true, note: '' })).toThrow()
    expect(() => reviewProof(ds, ctx(), who(ds, 'Dr. Asha Varghese'), { proofId: proof.id, approve: false, note: ' ' })).toThrow()
  })
})

describe('matching pools', () => {
  it('matches 1:1 within criteria and respects the per-campaign cap', () => {
    const ds = seed()
    const c = bySlug(ds, 'mechanical')
    const remaining = summarize(ds, c).remaining
    const quote = quoteMatch(ds, c, 2_000_00, remaining)
    expect(quote?.pool.name).toBe('Kerala & TN STEM Match')
    expect(quote?.amount).toBe(2_000_00)
    // cap is ₹25,000 per campaign and ₹16,000 is already used here
    expect(quoteMatch(ds, c, 20_000_00, remaining)?.amount).toBe(9_000_00)
  })

  it('never matches outside criteria', () => {
    const ds = seed()
    const sneha = bySlug(ds, 'designing')
    expect(quoteMatch(ds, sneha, 1_000_00, summarize(ds, sneha).remaining)).toBeNull()
  })

  it('a gift + match cannot overshoot the goal', () => {
    const ds = seed()
    const c = bySlug(ds, 'mechanical')
    const s = summarize(ds, c)
    donate(ds, ctx(), who(ds, 'Meera Iyer'), { campaignId: c.id, amount: s.remaining - 100_00 })
    expect(summarize(ds, c).raised).toBe(s.goal)
  })

  it('pool funding is recorded as a balanced ledger txn', () => {
    const ds = seed()
    const pool = createPool(ds, ctx(), who(ds, 'Meera Iyer'), {
      name: 'Test pool', description: '', budget: 5_000_00, ratio: 1, capPerCampaign: 1_000_00, fields: [], states: [],
    })
    expect(summarizePool(ds, pool.id).available).toBe(5_000_00)
    expect(unbalancedTxns(ds.ledger)).toEqual([])
  })
})

describe('closing a campaign', () => {
  it('refunds escrow pro-rata; matched money returns to its pool', () => {
    const ds = seed()
    const c = bySlug(ds, 'becoming-the-first-doctor')
    const pool = ds.pools.find((p) => p.name === 'First-Gen Medicine Fund')!
    const poolBefore = balance(ds.ledger, account.pool(pool.id))
    const escrowBefore = summarize(ds, c).escrow
    const matchedHere = ds.donations.filter((d) => d.campaignId === c.id && d.poolId).reduce((s, d) => s + d.amount, 0)

    abandonCampaign(ds, ctx(), ds.profiles.find((p) => p.id === c.studentId)!, { campaignId: c.id, reason: 'test' })

    expect(summarize(ds, c).escrow).toBe(0)
    // nothing released yet, so every contribution comes back in full
    expect(balance(ds.ledger, account.pool(pool.id)) - poolBefore).toBe(matchedHere)
    expect(summarize(ds, c).refunded).toBe(escrowBefore)
    expect(unbalancedTxns(ds.ledger)).toEqual([])
  })

  it('seeded closed campaign refunded only what was left after release', () => {
    const ds = seed()
    const s = summarize(ds, bySlug(ds, 'law-school'))
    expect(s.released).toBe(20_000_00)
    expect(s.refunded).toBe(1_000_00)
    expect(s.escrow).toBe(0)
  })
})

describe('trust + checks', () => {
  it('scores are transparent sums of signals', () => {
    const ds = seed()
    for (const c of ds.campaigns) {
      const t = trustScore(ds, c, NOW)
      expect(t.total).toBe(t.signals.reduce((s, x) => s + x.earned, 0))
      expect(t.total).toBeLessThanOrEqual(100)
    }
    const ravi = trustScore(ds, bySlug(ds, 'physics'), NOW)
    expect(ravi.signals.find((s) => s.key === 'email')!.earned).toBe(0)
  })

  it('flags reused files and mismatched amounts', () => {
    const ds = seed()
    const reused = ds.proofs[0].fileHash
    expect(checkProof(ds, { fileHash: reused, fileSize: 90_000, mimeType: 'application/pdf', claimedAmount: 100_00, trancheAmount: 100_00 })).toContain('duplicate_file')
    expect(checkProof(ds, { fileHash: 'new', fileSize: 90_000, mimeType: 'application/pdf', claimedAmount: 150_00, trancheAmount: 100_00 })).toEqual(['amount_mismatch'])
  })

  it('recommendations explain themselves', () => {
    const ds = seed()
    const recs = recommend(ds, who(ds, 'Meera Iyer'), NOW)
    expect(recs[0].reasons.length).toBeGreaterThan(0)
    expect(['Computer Science', 'Engineering']).toContain(recs[0].campaign.field)
  })
})

describe('milestone pledges', () => {
  it('fire automatically when a milestone is released, and can be matched', () => {
    const ds = seed()
    const c = bySlug(ds, 'finishing-my-cs')
    const raisedBefore = summarize(ds, c).raised
    const proof = ds.proofs.find((p) => p.campaignId === c.id && p.status === 'pending')!
    const r = reviewProof(ds, ctx(), who(ds, 'Dr. Asha Varghese'), { proofId: proof.id, approve: true, note: '' })
    expect(r.pledged).toBe(2_000_00) // Meera's pledge
    const pledgeGift = ds.donations.find((d) => d.message.startsWith('Milestone pledge'))!
    expect(pledgeGift.donorId).toBe(who(ds, 'Meera Iyer').id)
    // STEM pool cap is exhausted for Ananya, so no match: raised grows by exactly the pledge
    expect(summarize(ds, c).raised - raisedBefore).toBe(2_000_00)
    expect(unbalancedTxns(ds.ledger)).toEqual([])
  })

  it('a new pledge replaces the donor’s old one; cancelled pledges do not fire', () => {
    const ds = seed()
    const c = bySlug(ds, 'finishing-my-cs')
    const meera = who(ds, 'Meera Iyer')
    const p = createPledge(ds, ctx(), meera, { campaignId: c.id, amountPerMilestone: 500_00 })
    expect(ds.pledges.filter((x) => x.donorId === meera.id && x.campaignId === c.id && x.active)).toHaveLength(1)
    cancelPledge(ds, ctx(), meera, { pledgeId: p.id })
    const proof = ds.proofs.find((x) => x.campaignId === c.id && x.status === 'pending')!
    expect(reviewProof(ds, ctx(), who(ds, 'Dr. Asha Varghese'), { proofId: proof.id, approve: true, note: '' }).pledged).toBe(0)
  })
})

describe('concerns', () => {
  it('only contributors can raise; only verifiers resolve, with a public note', () => {
    const ds = seed()
    const c = bySlug(ds, 'designing')
    expect(() => raiseConcern(ds, ctx(), who(ds, 'Meera Iyer'), { campaignId: c.id, body: 'x'.repeat(30) })).toThrow(/Only people who gave/)
    const concern = raiseConcern(ds, ctx(), who(ds, 'Rohan Mehta'), { campaignId: c.id, body: 'Could you share the studio fee schedule please?' })
    expect(() => resolveConcern(ds, ctx(), who(ds, 'Rohan Mehta'), { concernId: concern.id, outcome: 'dismissed', note: 'ok' })).toThrow()
    expect(() => resolveConcern(ds, ctx(), who(ds, 'Dr. Asha Varghese'), { concernId: concern.id, outcome: 'dismissed', note: '' })).toThrow()
    resolveConcern(ds, ctx(), who(ds, 'Dr. Asha Varghese'), { concernId: concern.id, outcome: 'upheld', note: 'Asked the student to post the schedule.' })
    expect(ds.concerns.find((x) => x.id === concern.id)!.status).toBe('upheld')
  })
})
