import type {
  FeedEventDTO,
  MilestoneDTO,
  ProofReviewDTO,
  ScholarshipDTO,
  ScholarshipMetadata,
  StatsDTO,
} from "@fundmeup/shared";
import { BPS, COMPLETION_BONUS_BPS } from "@fundmeup/shared";
import { sql } from "../db/client";
import { fromUri } from "./cid";
import { demoStudentAddresses } from "./chain";

type ScholarshipRow = {
  id: string;
  student: string;
  goal: string;
  raised: string;
  withdrawn: string;
  refunded: string;
  deadline: Date;
  status: ScholarshipDTO["status"];
  current_milestone: number;
  approved_bps: number;
  donor_count: number;
  metadata_uri: string;
  metadata: ScholarshipMetadata | null;
  created_at: Date;
  created_tx: string;
};

type MilestoneRow = {
  scholarship_id: string;
  idx: number;
  bps: number;
  state: MilestoneDTO["state"];
  risk_score: number | null;
  proof_uri: string | null;
  submitted_at: Date | null;
  decided_at: Date | null;
  reject_reason: string | null;
};

type ReviewRow = {
  cid: string;
  scholarship_id: string;
  milestone: number;
  risk_score: number;
  recommendation: ProofReviewDTO["recommendation"];
  flags: ProofReviewDTO["flags"];
  checks: ProofReviewDTO["checks"] | null;
  extraction: ProofReviewDTO["extraction"];
  extractor: string;
  created_at: Date;
  mime: string | null;
};

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export const reviewDTO = (r: ReviewRow): ProofReviewDTO => ({
  cid: r.cid,
  scholarshipId: Number(r.scholarship_id),
  milestone: r.milestone,
  riskScore: r.risk_score,
  recommendation: r.recommendation,
  flags: r.flags,
  checks: r.checks ?? [],
  extraction: r.extraction,
  extractor: r.extractor,
  mime: r.mime ?? "application/octet-stream",
  createdAt: r.created_at.toISOString(),
});

async function hydrate(rows: ScholarshipRow[]): Promise<ScholarshipDTO[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const milestones = await sql<MilestoneRow[]>`
    select * from milestones where scholarship_id in ${sql(ids)} order by scholarship_id, idx`;
  const cids = milestones.map((m) => fromUri(m.proof_uri)).filter((c): c is string => !!c);
  const reviews = cids.length
    ? await sql<ReviewRow[]>`
        select r.*, b.mime from proof_reviews r left join blobs b on b.cid = r.cid where r.cid in ${sql(cids)}`
    : [];
  const key = (cid: string, sid: string | number, idx: number) => `${cid}:${sid}:${idx}`;
  const reviewByKey = new Map(reviews.map((r) => [key(r.cid, r.scholarship_id, r.milestone), reviewDTO(r)]));
  const demo = new Set(demoStudentAddresses());

  return rows.map((r) => ({
    id: Number(r.id),
    student: r.student,
    goal: r.goal,
    raised: r.raised,
    withdrawn: r.withdrawn,
    refunded: r.refunded,
    deadline: r.deadline.toISOString(),
    status: r.status,
    currentMilestone: r.current_milestone,
    approvedBps: r.approved_bps,
    donorCount: r.donor_count,
    metadataUri: r.metadata_uri,
    metadata: r.metadata,
    createdAt: r.created_at.toISOString(),
    createdTx: r.created_tx,
    isDemo: demo.has(r.student as `0x${string}`),
    milestones: milestones
      .filter((m) => m.scholarship_id === r.id)
      .map((m) => {
        const cid = fromUri(m.proof_uri);
        return {
          index: m.idx,
          bps: m.bps,
          state: m.state,
          riskScore: m.risk_score,
          proofUri: m.proof_uri,
          submittedAt: iso(m.submitted_at),
          decidedAt: iso(m.decided_at),
          rejectReason: m.reject_reason,
          title: r.metadata?.milestones[m.idx]?.title ?? `Milestone ${m.idx + 1}`,
          description: r.metadata?.milestones[m.idx]?.description ?? "",
          review: cid ? (reviewByKey.get(key(cid, m.scholarship_id, m.idx)) ?? null) : null,
        };
      }),
  }));
}

export async function listScholarships(opts: { status?: string; student?: string; donor?: string }) {
  const rows = await sql<ScholarshipRow[]>`
    select s.* from scholarships s
    where (${opts.status ?? null}::text is null or s.status = ${opts.status ?? null})
      and (${opts.student ?? null}::text is null or s.student = ${opts.student ?? null})
      and (${opts.donor ?? null}::text is null or exists (
        select 1 from contributions c where c.scholarship_id = s.id and c.donor = ${opts.donor ?? null}))
    order by (s.status = 'active') desc, s.created_at desc
    limit 100`;
  return hydrate(rows);
}

export async function getScholarship(id: number) {
  const rows = await sql<ScholarshipRow[]>`select * from scholarships where id = ${id}`;
  return (await hydrate(rows))[0] ?? null;
}

export async function scholarshipDonors(id: number) {
  return sql<{ donor: string; amount: string; refunded: boolean; first_at: Date }[]>`
    select donor, amount, refunded, first_at from contributions
    where scholarship_id = ${id} order by amount desc`;
}

type EventRow = {
  block_number: string;
  log_index: number;
  tx_hash: string;
  block_time: Date;
  name: string;
  scholarship_id: string | null;
  actor: string | null;
  amount: string | null;
  args: Record<string, unknown>;
};

const eventDTO = (e: EventRow): FeedEventDTO => ({
  id: `${e.block_number}-${e.log_index}`,
  name: e.name,
  scholarshipId: e.scholarship_id === null ? null : Number(e.scholarship_id),
  actor: e.actor,
  amount: e.amount,
  txHash: e.tx_hash,
  blockNumber: Number(e.block_number),
  blockTime: e.block_time.toISOString(),
  data: e.args,
});

export async function feed(opts: { scholarshipId?: number; actor?: string; limit?: number }) {
  const rows = await sql<EventRow[]>`
    select * from chain_events
    where (${opts.scholarshipId ?? null}::bigint is null or scholarship_id = ${opts.scholarshipId ?? null})
      and (${opts.actor ?? null}::text is null or actor = ${opts.actor ?? null})
    order by block_number desc, log_index desc
    limit ${Math.min(opts.limit ?? 30, 100)}`;
  return rows.map(eventDTO);
}

export async function stats(headBlock: bigint): Promise<StatsDTO> {
  const [s] = await sql<
    { raised: string; released: string; refunded: string; n: string; approved: string; donors: string; students: string; last_block: string | null }[]
  >`
    select
      coalesce((select sum(raised) from scholarships), 0)::text as raised,
      coalesce((select sum(withdrawn) from scholarships), 0)::text as released,
      coalesce((select sum(refunded) from scholarships), 0)::text as refunded,
      (select count(*) from scholarships)::text as n,
      (select count(*) from milestones where state = 'approved')::text as approved,
      (select count(distinct donor) from contributions)::text as donors,
      (select count(*) from students where active)::text as students,
      (select last_block::text from indexer_state where id = 1) as last_block`;
  const raised = BigInt(s!.raised);
  const withdrawn = BigInt(s!.released);
  const refunded = BigInt(s!.refunded);
  // Mirror FundMeUp.unlocked() per scholarship (integer division per row, like the contract).
  const rows = await sql<{ raised: string; approved_bps: number; status: string }[]>`
    select raised::text, approved_bps, status from scholarships`;
  let unlocked = 0n;
  for (const r of rows) {
    const total = BigInt(r.raised);
    if (r.status === "completed") { unlocked += total; continue; }
    const entitled = (total * BigInt(r.approved_bps)) / BigInt(BPS);
    unlocked += entitled - (entitled * BigInt(COMPLETION_BONUS_BPS)) / BigInt(BPS);
  }
  const released = unlocked > withdrawn ? unlocked : withdrawn;
  return {
    totalRaised: raised.toString(),
    totalReleased: released.toString(),
    totalWithdrawn: withdrawn.toString(),
    totalRefunded: refunded.toString(),
    escrowed: (raised - withdrawn - refunded).toString(),
    scholarships: Number(s!.n),
    donors: Number(s!.donors),
    milestonesApproved: Number(s!.approved),
    studentsVerified: Number(s!.students),
    indexedBlock: Number(s!.last_block ?? 0),
    headBlock: Number(headBlock),
  };
}

/** Milestones awaiting a verifier, with their AI review, riskiest first. */
export async function verifierQueue() {
  const rows = await sql<(MilestoneRow & { title: string | null; student: string })[]>`
    select m.*, s.metadata->>'title' as title, s.student
    from milestones m join scholarships s on s.id = m.scholarship_id
    where m.state = 'submitted' and s.status = 'active'
    order by m.submitted_at asc`;
  const ids = [...new Set(rows.map((r) => Number(r.scholarship_id)))];
  const full = await Promise.all(ids.map(getScholarship));
  return full.filter((s): s is ScholarshipDTO => !!s);
}
