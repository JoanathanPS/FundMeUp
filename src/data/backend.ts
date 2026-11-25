import type {
  CreateCampaignInput,
  CreatePoolInput,
  DonateInput,
} from '../domain/operations'
import type { Dataset, ID, Paise, Profile, Proof, Role } from '../domain/types'

export interface DonateResult {
  matched: Paise
  poolName: string | null
}

export interface ProofUpload {
  campaignId: ID
  file: File
  claimedAmount: Paise
  note: string
}

/**
 * The only thing the UI talks to. Two implementations:
 *   sandbox  — in-browser, seeded, resettable; runs src/domain/operations.ts
 *   supabase — Postgres + Auth + Storage; runs the SQL functions in supabase/migrations
 */
export interface Backend {
  kind: 'sandbox' | 'supabase'
  load(): Promise<Dataset>
  me(): Promise<Profile | null>
  onAuthChange(cb: () => void): () => void
  signOut(): Promise<void>

  /** sandbox: switch persona; supabase: not available */
  signInAs?(profileId: ID): Promise<void>
  /** supabase: magic link; sandbox: not available */
  signInWithEmail?(email: string, meta: { role: Exclude<Role, 'verifier'>; displayName: string }): Promise<void>
  /** sandbox only */
  reset?(): Promise<void>

  donate(input: DonateInput): Promise<DonateResult>
  createCampaign(input: CreateCampaignInput): Promise<string>
  submitProof(input: ProofUpload): Promise<void>
  reviewProof(input: { proofId: ID; approve: boolean; note: string }): Promise<void>
  verifyEnrolment(campaignId: ID): Promise<void>
  abandonCampaign(input: { campaignId: ID; reason: string }): Promise<void>
  createPool(input: CreatePoolInput): Promise<ID>
  postUpdate(input: { campaignId: ID; body: string; trancheId?: ID | null }): Promise<void>
  updateProfile(patch: Partial<Pick<Profile, 'displayName' | 'bio' | 'interests'>>): Promise<void>
  proofFileUrl(proof: Proof): Promise<string | null>
  createPledge(input: { campaignId: ID; amountPerMilestone: Paise }): Promise<void>
  cancelPledge(pledgeId: ID): Promise<void>
  raiseConcern(input: { campaignId: ID; trancheId?: ID | null; body: string }): Promise<void>
  resolveConcern(input: { concernId: ID; outcome: 'dismissed' | 'upheld'; note: string }): Promise<void>
}
