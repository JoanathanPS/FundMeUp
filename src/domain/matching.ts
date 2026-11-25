import { summarize, summarizePool, type CampaignSummary } from './escrow'
import { trustScore } from './trust'
import type { Campaign, Dataset, Paise, Pool, Profile } from './types'

/** Does a pool's criteria cover this campaign? Empty criteria list = "any". */
export function poolCovers(pool: Pool, campaign: Campaign): boolean {
  return (
    pool.active &&
    (pool.fields.length === 0 || pool.fields.includes(campaign.field)) &&
    (pool.states.length === 0 || pool.states.includes(campaign.state))
  )
}

export interface MatchQuote {
  pool: Pool
  amount: Paise
}

/**
 * Work out how much a single matching pool adds to a donation.
 *
 * match = min(gift × ratio, pool's remaining cap for this campaign,
 *             pool's unspent budget, campaign goal left after the gift)
 *
 * When several pools qualify the most generous one wins (ties → oldest pool),
 * so the donor always gets the best available multiplier. Only one pool
 * matches a given gift, which keeps the ledger easy to audit.
 */
export function quoteMatch(ds: Dataset, campaign: Campaign, gift: Paise, remainingBeforeGift: Paise): MatchQuote | null {
  const roomAfterGift = Math.max(0, remainingBeforeGift - gift)
  if (roomAfterGift === 0) return null

  let best: MatchQuote | null = null
  const pools = [...ds.pools].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  for (const pool of pools) {
    if (!poolCovers(pool, campaign)) continue
    const alreadyMatched = ds.donations
      .filter((d) => d.poolId === pool.id && d.campaignId === campaign.id)
      .reduce((s, d) => s + d.amount, 0)
    const amount = Math.floor(
      Math.min(gift * pool.ratio, pool.capPerCampaign - alreadyMatched, summarizePool(ds, pool.id).available, roomAfterGift),
    )
    if (amount > 0 && (!best || amount > best.amount)) best = { pool, amount }
  }
  return best
}

export interface Recommendation {
  campaign: Campaign
  summary: CampaignSummary
  score: number
  reasons: string[]
}

/**
 * Explainable ranking for the "For you" view. Deliberately not a black box:
 * every point of score maps to a reason we show the donor.
 *
 *   0.40  field matches an interest
 *   0.25  state matches an interest
 *   0.20  momentum: how close the next tranche is to unlocking
 *   0.15  trust score
 */
export function recommend(ds: Dataset, donor: Pick<Profile, 'interests'>, now = new Date()): Recommendation[] {
  const { fields, states } = donor.interests
  return ds.campaigns
    .filter((c) => c.status === 'active')
    .map((campaign) => {
      const summary = summarize(ds, campaign)
      const trust = trustScore(ds, campaign, now)
      const reasons: string[] = []
      let score = 0

      if (fields.includes(campaign.field)) {
        score += 0.4
        reasons.push(`Studies ${campaign.field}`)
      }
      if (states.includes(campaign.state)) {
        score += 0.25
        reasons.push(`Based in ${campaign.state}`)
      }
      const momentum = summary.next ? summary.next.progress : 0
      score += 0.2 * momentum
      if (summary.next && momentum >= 0.6 && summary.toUnlockNext > 0) {
        reasons.push(`${Math.round(momentum * 100)}% of the way to unlocking “${summary.next.title}”`)
      }
      score += 0.15 * (trust.total / 100)
      if (trust.total >= 70) reasons.push(`Trust score ${trust.total}`)

      const matchable = ds.pools.some((p) => poolCovers(p, campaign) && summarizePool(ds, p.id).available > 0)
      if (matchable) reasons.push('Gifts are currently matched')

      return { campaign, summary, score, reasons }
    })
    .sort((a, b) => b.score - a.score)
}
