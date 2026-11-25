/**
 * Domain model. Every amount is an integer number of paise (1 INR = 100 paise),
 * so money never touches floating point.
 *
 * The same shapes are produced by both data backends (in-browser sandbox and
 * Supabase); all derived numbers (raised, escrow, trust…) are computed from
 * these raw rows by the pure functions in this folder.
 */

export type Paise = number
export type ID = string

export type Role = 'student' | 'donor' | 'verifier'

export interface Profile {
  id: ID
  displayName: string
  role: Role
  email: string | null
  bio: string
  city: string
  state: string
  /** Donor interests, used by the explainable ranking in matching.ts */
  interests: { fields: string[]; states: string[] }
  createdAt: string
}

export interface Institution {
  id: ID
  name: string
  city: string
  state: string
  /** e.g. "iitm.ac.in" — a student whose account email is on this domain is email-verified */
  emailDomain: string
  kind: 'university' | 'college' | 'school'
}

export type CampaignStatus = 'active' | 'completed' | 'abandoned'
export type PayoutTarget = 'institution' | 'student'

export interface Campaign {
  id: ID
  slug: string
  studentId: ID
  institutionId: ID
  title: string
  summary: string
  story: string
  field: string
  program: string
  yearOfStudy: number
  city: string
  state: string
  status: CampaignStatus
  payoutTo: PayoutTarget
  /** student's account email is on the institution's domain */
  emailVerified: boolean
  /** a verifier has checked an enrolment document */
  enrolmentVerified: boolean
  /** non-binding pledge to fund a future student after graduating */
  pledgeForward: boolean
  createdAt: string
}

/**
 * Persisted tranche status. "funded / ready / locked" are *derived* from the
 * ledger (see escrow.ts) and never stored, so they cannot drift.
 */
export type TrancheStatus = 'pending' | 'released' | 'refunded'

export interface Tranche {
  id: ID
  campaignId: ID
  seq: number
  title: string
  purpose: string
  amount: Paise
  dueDate: string
  status: TrancheStatus
  releasedAt: string | null
}

export type ProofStatus = 'pending' | 'approved' | 'rejected'

export type ProofFlag = 'duplicate_file' | 'amount_mismatch' | 'unsupported_type' | 'tiny_file'

export interface Proof {
  id: ID
  trancheId: ID
  campaignId: ID
  submittedBy: ID
  fileName: string
  fileHash: string
  fileSize: number
  mimeType: string
  /** storage key (Supabase) or data URL (sandbox) */
  fileRef: string | null
  claimedAmount: Paise
  note: string
  flags: ProofFlag[]
  status: ProofStatus
  reviewerId: ID | null
  reviewNote: string
  createdAt: string
  reviewedAt: string | null
}

export interface Donation {
  id: ID
  campaignId: ID
  /** null for guest donors */
  donorId: ID | null
  donorName: string
  amount: Paise
  message: string
  anonymous: boolean
  /** set when this row is a pool match rather than a person's gift */
  poolId: ID | null
  /** the person's donation this match was triggered by */
  matchOf: ID | null
  createdAt: string
}

export interface Pool {
  id: ID
  sponsorId: ID
  name: string
  description: string
  budget: Paise
  /** pool rupees added per donor rupee, e.g. 1 for 1:1, 0.5 for 1:2 */
  ratio: number
  capPerCampaign: Paise
  /** empty = any */
  fields: string[]
  /** empty = any */
  states: string[]
  active: boolean
  createdAt: string
}

export type LedgerKind = 'donation' | 'match' | 'pool_funding' | 'release' | 'refund'

/**
 * One leg of a double-entry transaction. All legs sharing a txnId sum to zero.
 *
 * Accounts:
 *   external          money entering/leaving the system (payment rail)
 *   escrow:<campaign> held for a campaign, not yet released
 *   payout:<campaign> released to the institution / student
 *   pool:<pool>       unspent matching-pool budget
 */
export interface LedgerEntry {
  id: ID
  txnId: ID
  account: string
  amount: Paise
  kind: LedgerKind
  campaignId: ID | null
  trancheId: ID | null
  donationId: ID | null
  poolId: ID | null
  memo: string
  createdAt: string
}

export interface Update {
  id: ID
  campaignId: ID
  authorId: ID
  trancheId: ID | null
  body: string
  createdAt: string
}

/**
 * A standing, progress-triggered gift: "each time this student unlocks a
 * milestone, give ₹X toward the next one". Recurring giving tied to proof
 * rather than to the calendar.
 */
export interface Pledge {
  id: ID
  campaignId: ID
  donorId: ID
  amountPerMilestone: Paise
  active: boolean
  createdAt: string
}

export type ConcernStatus = 'open' | 'dismissed' | 'upheld'

/** A donor flags something about a campaign; a verifier must answer it publicly. */
export interface Concern {
  id: ID
  campaignId: ID
  trancheId: ID | null
  raisedBy: ID
  body: string
  status: ConcernStatus
  resolution: string
  resolvedBy: ID | null
  createdAt: string
  resolvedAt: string | null
}

/** Everything the UI reads. Backends return this; selectors derive the rest. */
export interface Dataset {
  profiles: Profile[]
  institutions: Institution[]
  campaigns: Campaign[]
  tranches: Tranche[]
  proofs: Proof[]
  donations: Donation[]
  pools: Pool[]
  ledger: LedgerEntry[]
  updates: Update[]
  pledges: Pledge[]
  concerns: Concern[]
}

export const FIELDS = [
  'Engineering',
  'Medicine',
  'Computer Science',
  'Law',
  'Design',
  'Commerce',
  'Sciences',
  'Humanities',
  'Nursing',
  'Vocational',
] as const

export const STATES = [
  'Kerala',
  'Tamil Nadu',
  'Karnataka',
  'Maharashtra',
  'Telangana',
  'Delhi',
  'West Bengal',
  'Uttar Pradesh',
  'Bihar',
  'Odisha',
] as const

export const account = {
  external: 'external',
  escrow: (campaignId: ID) => `escrow:${campaignId}`,
  payout: (campaignId: ID) => `payout:${campaignId}`,
  pool: (poolId: ID) => `pool:${poolId}`,
}
