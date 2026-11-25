/**
 * In-browser backend. Runs the exact domain operations the tests cover, on a
 * dataset seeded by running those same operations. State is kept in this
 * browser so a reviewer can play every role end-to-end with no setup; the
 * "Reset" button rebuilds it from the seed.
 */
import * as ops from '../domain/operations'
import type { Dataset, Profile } from '../domain/types'
import { sha256Hex } from '../lib/hash'
import type { Backend } from './backend'
import { buildSeed } from './seed'

const KEY = 'fundmeup.sandbox.v3'
const ME_KEY = 'fundmeup.sandbox.me'

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}
function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode / quota — sandbox still works for this tab */
  }
}

const MAX_INLINE_FILE = 1_500_000 // keep data URLs small enough for localStorage

function fileToDataUrl(file: File): Promise<string | null> {
  if (file.size > MAX_INLINE_FILE) return Promise.resolve(null)
  return new Promise((resolve) => {
    const r = new FileReader()
    r.onload = () => resolve(typeof r.result === 'string' ? r.result : null)
    r.onerror = () => resolve(null)
    r.readAsDataURL(file)
  })
}

export function createSandboxBackend(): Backend {
  let ds: Dataset = read<Dataset>(KEY) ?? buildSeed()
  let meId: string | null = read<string>(ME_KEY)
  const listeners = new Set<() => void>()
  const ctx: ops.Ctx = { now: () => new Date().toISOString(), id: () => crypto.randomUUID() }

  const me = (): Profile | null => ds.profiles.find((p) => p.id === meId) ?? null
  const persist = () => write(KEY, ds)

  /** Run an operation on a copy; commit only if it succeeds (all-or-nothing, like a DB txn). */
  function tx<T>(fn: (draft: Dataset, actor: Profile | null) => T): T {
    const draft = structuredClone(ds)
    const result = fn(draft, draft.profiles.find((p) => p.id === meId) ?? null)
    ds = draft
    persist()
    return result
  }

  return {
    kind: 'sandbox',
    async load() {
      return structuredClone(ds)
    },
    async me() {
      return me()
    },
    onAuthChange(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    async signInAs(profileId) {
      meId = profileId
      write(ME_KEY, profileId)
      listeners.forEach((l) => l())
    },
    async signOut() {
      meId = null
      write(ME_KEY, null)
      listeners.forEach((l) => l())
    },
    async reset() {
      ds = buildSeed()
      persist()
    },

    async donate(input) {
      const { match } = tx((d, a) => ops.donate(d, ctx, a, input))
      return { matched: match?.amount ?? 0, poolName: match?.donorName ?? null }
    },
    async createCampaign(input) {
      return tx((d, a) => ops.createCampaign(d, ctx, a, input)).slug
    },
    async submitProof({ campaignId, file, claimedAmount, note }) {
      const [fileHash, fileRef] = await Promise.all([sha256Hex(file), fileToDataUrl(file)])
      tx((d, a) =>
        ops.submitProof(d, ctx, a, {
          campaignId,
          fileName: file.name,
          fileHash,
          fileSize: file.size,
          mimeType: file.type || 'application/octet-stream',
          fileRef,
          claimedAmount,
          note,
        }),
      )
    },
    async reviewProof(input) {
      tx((d, a) => ops.reviewProof(d, ctx, a, input))
    },
    async verifyEnrolment(campaignId) {
      tx((d, a) => ops.verifyEnrolment(d, ctx, a, { campaignId }))
    },
    async abandonCampaign(input) {
      tx((d, a) => ops.abandonCampaign(d, ctx, a, input))
    },
    async createPool(input) {
      return tx((d, a) => ops.createPool(d, ctx, a, input)).id
    },
    async postUpdate(input) {
      tx((d, a) => ops.postUpdate(d, ctx, a, input))
    },
    async updateProfile(patch) {
      tx((d, a) => ops.updateProfile(d, ctx, a, patch))
    },
    async proofFileUrl(proof) {
      return proof.fileRef
    },
    async createPledge(input) {
      tx((d, a) => ops.createPledge(d, ctx, a, input))
    },
    async cancelPledge(pledgeId) {
      tx((d, a) => ops.cancelPledge(d, ctx, a, { pledgeId }))
    },
    async raiseConcern(input) {
      tx((d, a) => ops.raiseConcern(d, ctx, a, input))
    },
    async resolveConcern(input) {
      tx((d, a) => ops.resolveConcern(d, ctx, a, input))
    },
  }
}
