import type { TransactionSql } from "postgres";
import type { ScholarshipMetadata } from "@fundmeup/shared";
import { fromUri } from "../lib/cid";

export type DecodedEvent = {
  blockNumber: bigint;
  logIndex: number;
  txHash: string;
  blockTime: Date;
  contract: "fundMeUp" | "identity";
  name: string;
  args: Record<string, unknown>;
};

type Tx = TransactionSql<{ bigint: bigint }>;
const lc = (v: unknown) => String(v).toLowerCase();
const str = (v: unknown) => (typeof v === "bigint" ? v.toString() : String(v));

/** Pulls the scholarship id / actor / amount out of an event for the feed columns. */
export function feedColumns(e: DecodedEvent) {
  const a = e.args;
  const scholarshipId = "id" in a ? str(a.id) : null;
  const actor =
    (a.donor ?? a.student ?? a.verifier ?? a.by ?? null) !== null
      ? lc(a.donor ?? a.student ?? a.verifier ?? a.by)
      : null;
  const amount = "amount" in a ? str(a.amount) : "goal" in a ? str(a.goal) : null;
  return { scholarshipId, actor, amount };
}

async function loadMetadata(tx: Tx, uri: string): Promise<ScholarshipMetadata | null> {
  const cid = fromUri(uri);
  if (!cid) return null;
  const [blob] = await tx<{ bytes: Buffer }[]>`select bytes from blobs where cid = ${cid}`;
  if (!blob) return null;
  try {
    return JSON.parse(blob.bytes.toString("utf8")) as ScholarshipMetadata;
  } catch {
    return null;
  }
}

/**
 * Applies one event to the read model. Called exactly once per event (the caller only
 * projects events whose insert into chain_events was new), so the arithmetic below is
 * safe to do incrementally. Replaying chain_events from scratch rebuilds the same state.
 */
export async function project(tx: Tx, e: DecodedEvent) {
  const a = e.args;
  const at = e.blockTime;
  switch (e.name) {
    case "ScholarshipCreated": {
      const id = str(a.id);
      const uri = String(a.metadataURI);
      const metadata = await loadMetadata(tx, uri);
      await tx`
        insert into scholarships (id, student, goal, deadline, metadata_uri, metadata, created_at, created_tx)
        values (${id}, ${lc(a.student)}, ${str(a.goal)}, ${new Date(Number(a.deadline) * 1000)},
                ${uri}, ${metadata ? tx.json(metadata as never) : null}, ${at}, ${e.txHash})
        on conflict (id) do nothing`;
      const weights = a.milestoneBps as readonly number[];
      for (const [idx, bps] of weights.entries()) {
        await tx`insert into milestones (scholarship_id, idx, bps) values (${id}, ${idx}, ${bps})
                 on conflict do nothing`;
      }
      break;
    }
    case "Funded": {
      const id = str(a.id);
      await tx`
        insert into contributions (scholarship_id, donor, amount, first_at)
        values (${id}, ${lc(a.donor)}, ${str(a.amount)}, ${at})
        on conflict (scholarship_id, donor) do update set amount = contributions.amount + excluded.amount`;
      await tx`
        update scholarships set raised = ${str(a.raised)},
          donor_count = (select count(*) from contributions where scholarship_id = ${id})
        where id = ${id}`;
      break;
    }
    case "ProofSubmitted":
      await tx`
        update milestones set state = 'submitted', proof_uri = ${String(a.proofURI)},
          submitted_at = ${at}, reject_reason = null, decided_at = null
        where scholarship_id = ${str(a.id)} and idx = ${Number(a.milestone)}`;
      break;
    case "MilestoneApproved": {
      const id = str(a.id);
      const idx = Number(a.milestone);
      await tx`
        update milestones set state = 'approved', risk_score = ${Number(a.riskScore)}, decided_at = ${at}
        where scholarship_id = ${id} and idx = ${idx}`;
      await tx`
        update scholarships s set approved_bps = s.approved_bps + m.bps, current_milestone = ${idx + 1}
        from milestones m where s.id = ${id} and m.scholarship_id = s.id and m.idx = ${idx}`;
      break;
    }
    case "MilestoneRejected":
      await tx`
        update milestones set state = 'rejected', reject_reason = ${String(a.reason)}, decided_at = ${at}
        where scholarship_id = ${str(a.id)} and idx = ${Number(a.milestone)}`;
      break;
    case "ScholarshipCompleted":
      await tx`update scholarships set status = 'completed' where id = ${str(a.id)}`;
      break;
    case "ScholarshipCancelled":
      await tx`update scholarships set status = 'cancelled' where id = ${str(a.id)}`;
      break;
    case "Withdrawn":
      await tx`update scholarships set withdrawn = withdrawn + ${str(a.amount)} where id = ${str(a.id)}`;
      break;
    case "Refunded":
      await tx`update scholarships set refunded = refunded + ${str(a.amount)} where id = ${str(a.id)}`;
      await tx`update contributions set refunded = true
               where scholarship_id = ${str(a.id)} and donor = ${lc(a.donor)}`;
      break;
    case "StudentVerified":
      await tx`
        insert into students (address, token_id, institution, ai_score, verified_at)
        values (${lc(a.student)}, ${str(a.tokenId)}, ${String(a.institution)}, ${Number(a.aiScore)}, ${at})
        on conflict (address) do update set active = true`;
      await tx`update applications set status = 'approved'
               where address = ${lc(a.student)} and status = 'pending'`;
      break;
    case "VerificationRevoked":
      await tx`update students set active = false where address = ${lc(a.student)}`;
      break;
  }
}
