import type { Campaign, Dataset, Paise, ProofFlag } from './types'

export interface TrustSignal {
  key: 'email' | 'enrolment' | 'payout' | 'track_record' | 'recent_update'
  label: string
  detail: string
  earned: number
  max: number
}

export interface TrustScore {
  total: number
  signals: TrustSignal[]
}

const DAY = 24 * 60 * 60 * 1000

/**
 * A transparent, additive trust score (0–100). Each signal is something a
 * donor can check for themselves; none of it is a hidden model.
 */
export function trustScore(ds: Dataset, campaign: Campaign, now = new Date()): TrustScore {
  const institution = ds.institutions.find((i) => i.id === campaign.institutionId)
  const reviewed = ds.proofs.filter((p) => p.campaignId === campaign.id && p.status !== 'pending')
  const approved = reviewed.filter((p) => p.status === 'approved').length
  const lastUpdate = ds.updates
    .filter((u) => u.campaignId === campaign.id)
    .map((u) => new Date(u.createdAt).getTime())
    .sort((a, b) => b - a)[0]
  const recent = lastUpdate !== undefined && now.getTime() - lastUpdate <= 45 * DAY

  const signals: TrustSignal[] = [
    {
      key: 'email',
      label: 'Institution email',
      detail: campaign.emailVerified
        ? `Account email is on ${institution?.emailDomain ?? 'the institution’s domain'}`
        : 'Not yet confirmed with an institution email',
      earned: campaign.emailVerified ? 25 : 0,
      max: 25,
    },
    {
      key: 'enrolment',
      label: 'Enrolment checked',
      detail: campaign.enrolmentVerified
        ? 'A verifier reviewed an enrolment document'
        : 'Enrolment document not reviewed yet',
      earned: campaign.enrolmentVerified ? 25 : 0,
      max: 25,
    },
    {
      key: 'payout',
      label: 'Paid to institution',
      detail:
        campaign.payoutTo === 'institution'
          ? 'Released money goes straight to the institution’s fee account'
          : 'Released money goes to the student',
      earned: campaign.payoutTo === 'institution' ? 15 : 0,
      max: 15,
    },
    {
      key: 'track_record',
      label: 'Proof track record',
      detail: reviewed.length
        ? `${approved} of ${reviewed.length} submitted proofs approved`
        : 'No proofs reviewed yet',
      earned: reviewed.length ? Math.round((approved / reviewed.length) * 25) : 0,
      max: 25,
    },
    {
      key: 'recent_update',
      label: 'Keeps donors posted',
      detail: recent ? 'Posted an update in the last 45 days' : 'No update in the last 45 days',
      earned: recent ? 10 : 0,
      max: 10,
    },
  ]

  return { total: signals.reduce((s, x) => s + x.earned, 0), signals }
}

const ACCEPTED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']

/**
 * Automated checks run on every proof before a human sees it. They don't
 * decide anything; they tell the verifier where to look.
 */
export function checkProof(
  ds: Dataset,
  input: { fileHash: string; fileSize: number; mimeType: string; claimedAmount: Paise; trancheAmount: Paise },
): ProofFlag[] {
  const flags: ProofFlag[] = []
  if (ds.proofs.some((p) => p.fileHash === input.fileHash)) flags.push('duplicate_file')
  if (Math.abs(input.claimedAmount - input.trancheAmount) > input.trancheAmount * 0.1) flags.push('amount_mismatch')
  if (!ACCEPTED_TYPES.includes(input.mimeType)) flags.push('unsupported_type')
  if (input.fileSize < 10 * 1024) flags.push('tiny_file')
  return flags
}

export const FLAG_COPY: Record<ProofFlag, { label: string; detail: string; severity: 'high' | 'medium' }> = {
  duplicate_file: {
    label: 'Duplicate file',
    detail: 'This exact file (same SHA-256) was already submitted as proof somewhere on the platform.',
    severity: 'high',
  },
  amount_mismatch: {
    label: 'Amount differs',
    detail: 'The amount on the receipt is more than 10% away from the tranche amount.',
    severity: 'medium',
  },
  unsupported_type: {
    label: 'Unusual file type',
    detail: 'Expected a PDF or an image of the receipt.',
    severity: 'medium',
  },
  tiny_file: {
    label: 'Very small file',
    detail: 'Under 10 KB — may be blank or a placeholder.',
    severity: 'medium',
  },
}

export function proofRisk(flags: ProofFlag[]): 'high' | 'medium' | 'low' {
  if (flags.some((f) => FLAG_COPY[f].severity === 'high')) return 'high'
  return flags.length ? 'medium' : 'low'
}
