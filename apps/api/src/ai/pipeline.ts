import type { ProofExtraction, ProofReviewDTO, RiskFlag, ScholarshipMetadata } from "@fundmeup/shared";
import { sql } from "../db/client";
import { putBlob, HttpError } from "../lib/storage";
import { extract } from "./extract";
import { scoreRisk, type RiskContext } from "./risk";

/**
 * Proof pipeline: file -> content-addressed store (IPFS CID) -> document extraction
 * -> risk rules -> stored review the verifier queue reads. Returns the URI the student
 * puts on-chain with submitProof.
 */
export async function reviewProof(input: {
  scholarshipId: number;
  bytes: Uint8Array;
  mime: string;
  uploader: string;
}): Promise<ProofReviewDTO & { uri: string }> {
  const [s] = await sql<
    { student: string; status: string; current_milestone: number; metadata: ScholarshipMetadata | null; created_at: Date }[]
  >`select student, status, current_milestone, metadata, created_at from scholarships where id = ${input.scholarshipId}`;
  if (!s) throw new HttpError(404, "Scholarship not found");
  if (s.status !== "active") throw new HttpError(409, "Scholarship is not active");

  const { cid, uri } = await putBlob(input.bytes, input.mime, input.uploader);
  const milestone = s.current_milestone;

  const { extraction, extractor } = await extract(input.bytes, input.mime);
  const risk = scoreRisk(extraction, await riskContext({ ...s, id: input.scholarshipId }, milestone, cid, new Date()));

  const [row] = await sql<{ created_at: Date }[]>`
    insert into proof_reviews (cid, scholarship_id, milestone, risk_score, recommendation, flags, checks, extraction, extractor)
    values (${cid}, ${input.scholarshipId}, ${milestone}, ${risk.riskScore}, ${risk.recommendation},
            ${sql.json(risk.flags as never)}, ${sql.json(risk.checks as never)}, ${sql.json(extraction as never)}, ${extractor})
    on conflict (cid, scholarship_id, milestone) do update set
      risk_score = excluded.risk_score, recommendation = excluded.recommendation, flags = excluded.flags,
      checks = excluded.checks, extraction = excluded.extraction, extractor = excluded.extractor
    returning created_at`;

  return {
    uri,
    cid,
    scholarshipId: input.scholarshipId,
    milestone,
    ...risk,
    extraction,
    extractor,
    mime: input.mime,
    createdAt: row!.created_at.toISOString(),
  };
}

type ScholarshipCtx = { id: number; student: string; metadata: ScholarshipMetadata | null; created_at: Date };

/** What a proof is compared against: the enrolment credential, the scholarship, and every other proof. */
async function riskContext(s: ScholarshipCtx, milestone: number, cid: string, now: Date): Promise<RiskContext> {
  // Same file used anywhere else? (Exact-bytes match via the CID.)
  const dupes = await sql<{ scholarship_id: string; idx: number }[]>`
    select scholarship_id::text, idx from milestones
    where proof_uri = ${"ipfs://" + cid} and not (scholarship_id = ${s.id} and idx = ${milestone})
    union
    select scholarship_id::text, milestone from proof_reviews
    where cid = ${cid} and not (scholarship_id = ${s.id} and milestone = ${milestone})`;
  const [credential] = await sql<{ institution: string }[]>`
    select institution from students where address = ${s.student}`;
  return {
    expectedInstitution: credential?.institution ?? s.metadata?.institution ?? null,
    expectedStudentName: s.metadata?.studentName ?? null,
    milestoneTitle: s.metadata?.milestones[milestone]?.title ?? "",
    scholarshipCreatedAt: s.created_at,
    now,
    duplicateOf: dupes.map((d) => ({ scholarshipId: Number(d.scholarship_id), milestone: d.idx })),
  };
}

/**
 * Reviews stored before per-rule checks existed have `checks = []`. Re-run the rules on
 * their stored extraction, dated at the review so "future date" means what it meant then.
 * Reuse is taken from the stored flags, not re-queried: a later submission of the same file
 * makes the later proof the duplicate, never the original.
 * The second condition repairs rows an earlier version of this backfill got wrong that way.
 */
export async function backfillChecks() {
  const rows = await sql<{ cid: string; scholarship_id: string; milestone: number; extraction: ProofExtraction; flags: RiskFlag[]; created_at: Date }[]>`
    select cid, scholarship_id::text, milestone, extraction, flags, created_at from proof_reviews
    where checks = '[]'::jsonb
       or (checks @> '[{"code":"DUPLICATE_DOCUMENT","status":"fail"}]'::jsonb
           and not flags @> '[{"code":"DUPLICATE_DOCUMENT"}]'::jsonb)`;
  for (const r of rows) {
    const [s] = await sql<{ student: string; metadata: ScholarshipMetadata | null; created_at: Date }[]>`
      select student, metadata, created_at from scholarships where id = ${r.scholarship_id}`;
    if (!s) continue;
    const ctx = await riskContext({ ...s, id: Number(r.scholarship_id) }, r.milestone, r.cid, r.created_at);
    const dup = r.flags.find((f) => f.code === "DUPLICATE_DOCUMENT");
    const { checks } = scoreRisk(r.extraction, { ...ctx, duplicateOf: [] });
    if (dup) checks[0] = { code: "DUPLICATE_DOCUMENT", label: "File not used before", status: "fail", detail: dup.message };
    await sql`update proof_reviews set checks = ${sql.json(checks as never)}
      where cid = ${r.cid} and scholarship_id = ${r.scholarship_id} and milestone = ${r.milestone}`;
  }
  return rows.length;
}

/** Enrolment check for the soulbound credential (same extractor, simpler rules). */
export async function reviewEnrolment(input: {
  bytes: Uint8Array;
  mime: string;
  institution: string;
  studentName: string;
}) {
  const { extraction, extractor } = await extract(input.bytes, input.mime);
  const risk = scoreRisk(extraction, {
    expectedInstitution: input.institution,
    expectedStudentName: input.studentName,
    milestoneTitle: "enrolment",
    scholarshipCreatedAt: new Date(),
    now: new Date(),
    duplicateOf: [],
  });
  return { extraction, extractor, ...risk, aiScore: Math.max(0, 100 - risk.riskScore) };
}
