/**
 * Supabase backend. Reads are plain selects (everything public is
 * world-readable by RLS); every write is an RPC into a SECURITY DEFINER
 * function that re-checks the caller — see supabase/migrations.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Dataset, Profile } from '../domain/types'
import { sha256Hex } from '../lib/hash'
import type { Backend } from './backend'

type Row = Record<string, any>

const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())
function toCamel<T>(row: Row): T {
  const out: Row = {}
  for (const [k, v] of Object.entries(row)) out[camel(k)] = v
  return out as T
}

const PROFILE_COLS = 'id, display_name, role, bio, city, state, interests, created_at'
const PROOF_COLS =
  'id, tranche_id, campaign_id, submitted_by, file_name, file_hash, file_size, mime_type, claimed_amount, note, flags, status, reviewer_id, review_note, created_at, reviewed_at'

async function rows<T>(q: PromiseLike<{ data: Row[] | null; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await q
  if (error) throw new Error(error.message)
  return (data ?? []).map((r) => toCamel<T>(r))
}

async function rpc<T = unknown>(sb: SupabaseClient, fn: string, args: Row): Promise<T> {
  const { data, error } = await sb.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

const proofPath = (profileId: string, hash: string, name: string) =>
  `${profileId}/${hash.slice(0, 16)}-${name.replace(/[^\w.-]+/g, '_')}`

export function createSupabaseBackend(url: string, anonKey: string): Backend {
  const sb = createClient(url, anonKey)

  return {
    kind: 'supabase',

    async load() {
      const [profiles, institutions, campaigns, tranches, proofs, donations, pools, ledger, updates, pledges, concerns] = await Promise.all([
        rows<Profile>(sb.from('profiles').select(PROFILE_COLS)),
        rows(sb.from('institutions').select('*')),
        rows(sb.from('campaigns').select('*')),
        rows(sb.from('tranches').select('*')),
        rows(sb.from('proofs').select(PROOF_COLS)),
        rows(sb.from('donations').select('*').order('created_at')),
        rows(sb.from('pools').select('*')),
        rows(sb.from('ledger_entries').select('*').order('created_at')),
        rows(sb.from('updates').select('*')),
        rows(sb.from('pledges').select('*')),
        rows(sb.from('concerns').select('*')),
      ])
      return {
        profiles: profiles.map((p) => ({ ...p, email: null })),
        institutions,
        campaigns,
        tranches: tranches.map((t: any) => ({ ...t, amount: Number(t.amount) })),
        proofs: proofs.map((p: any) => ({ ...p, fileRef: null, claimedAmount: Number(p.claimedAmount) })),
        donations: donations.map((d: any) => ({ ...d, amount: Number(d.amount) })),
        pools: pools.map((p: any) => ({
          ...p,
          ratio: Number(p.ratio),
          budget: Number(p.budget),
          capPerCampaign: Number(p.capPerCampaign),
        })),
        ledger: ledger.map((e: any) => ({ ...e, amount: Number(e.amount) })),
        updates,
        pledges: pledges.map((p: any) => ({ ...p, amountPerMilestone: Number(p.amountPerMilestone) })),
        concerns,
      } as Dataset
    },

    async me() {
      const { data: session } = await sb.auth.getSession()
      if (!session.session) return null
      const data = await rpc<Row | null>(sb, 'my_profile', {})
      return data ? toCamel<Profile>(data) : null
    },

    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange(() => cb())
      return () => data.subscription.unsubscribe()
    },

    async signInWithEmail(email, meta) {
      const { error } = await sb.auth.signInWithOtp({
        email,
        options: {
          data: { role: meta.role, display_name: meta.displayName },
          emailRedirectTo: `${window.location.origin}/dashboard`,
        },
      })
      if (error) throw new Error(error.message)
    },

    async signOut() {
      await sb.auth.signOut()
    },

    async donate(input) {
      const r = await rpc<{ matched: number; pool: string | null }>(sb, 'donate', {
        p_campaign: input.campaignId,
        p_amount: input.amount,
        p_message: input.message ?? '',
        p_anonymous: !!input.anonymous,
        p_guest_name: input.guestName ?? null,
      })
      return { matched: Number(r.matched), poolName: r.pool }
    },

    async createCampaign(input) {
      return rpc<string>(sb, 'create_campaign', { p: input })
    },

    async submitProof({ campaignId, file, claimedAmount, note }) {
      const me = await this.me()
      if (!me) throw new Error('Sign in first')
      const fileHash = await sha256Hex(file)
      const path = proofPath(me.id, fileHash, file.name)
      const up = await sb.storage.from('proofs').upload(path, file, { upsert: false })
      if (up.error && !/exists/i.test(up.error.message)) throw new Error(up.error.message)
      await rpc(sb, 'submit_proof', {
        p_campaign: campaignId,
        p_file_name: file.name,
        p_file_hash: fileHash,
        p_file_size: file.size,
        p_mime: file.type || 'application/octet-stream',
        p_file_ref: path,
        p_claimed: claimedAmount,
        p_note: note,
      })
    },

    async reviewProof({ proofId, approve, note }) {
      await rpc(sb, 'review_proof', { p_proof: proofId, p_approve: approve, p_note: note })
    },
    async verifyEnrolment(campaignId) {
      await rpc(sb, 'verify_enrolment', { p_campaign: campaignId })
    },
    async abandonCampaign({ campaignId, reason }) {
      await rpc(sb, 'abandon_campaign', { p_campaign: campaignId, p_reason: reason })
    },
    async createPool(i) {
      return rpc<string>(sb, 'create_pool', {
        p_name: i.name,
        p_description: i.description,
        p_budget: i.budget,
        p_ratio: i.ratio,
        p_cap: i.capPerCampaign,
        p_fields: i.fields,
        p_states: i.states,
      })
    },
    async postUpdate({ campaignId, body, trancheId }) {
      await rpc(sb, 'post_update', { p_campaign: campaignId, p_body: body, p_tranche: trancheId ?? null })
    },
    async updateProfile(patch) {
      await rpc(sb, 'update_profile', {
        p_display_name: patch.displayName ?? null,
        p_bio: patch.bio ?? null,
        p_interests: patch.interests ?? null,
      })
    },
    async createPledge({ campaignId, amountPerMilestone }) {
      await rpc(sb, 'create_pledge', { p_campaign: campaignId, p_amount: amountPerMilestone })
    },
    async cancelPledge(pledgeId) {
      await rpc(sb, 'cancel_pledge', { p_pledge: pledgeId })
    },
    async raiseConcern({ campaignId, trancheId, body }) {
      await rpc(sb, 'raise_concern', { p_campaign: campaignId, p_tranche: trancheId ?? null, p_body: body })
    },
    async resolveConcern({ concernId, outcome, note }) {
      await rpc(sb, 'resolve_concern', { p_concern: concernId, p_outcome: outcome, p_note: note })
    },
    async proofFileUrl(proof) {
      // file_ref isn't publicly readable, but the path is deterministic; storage
      // RLS decides whether this caller (uploader or verifier) may sign it.
      const signed = await sb.storage.from('proofs').createSignedUrl(proofPath(proof.submittedBy, proof.fileHash, proof.fileName), 300)
      return signed.data?.signedUrl ?? null
    },
  }
}
