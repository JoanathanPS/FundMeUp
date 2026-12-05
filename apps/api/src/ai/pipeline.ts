import type { ProofReviewDTO, ScholarshipMetadata } from "@fundmeup/shared";
import { sql } from "../db/client";
import { putBlob, HttpError } from "../lib/storage";
import { extract } from "./extract";
import { scoreRisk } from "./risk";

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

  // Same file used anywhere else? (Exact-bytes match via the CID.)
  const dupes = await sql<{ scholarship_id: string; idx: number }[]>`
    select scholarship_id::text, idx from milestones
    where proof_uri = ${uri} and not (scholarship_id = ${input.scholarshipId} and idx = ${milestone})
    union
    select scholarship_id::text, milestone from proof_reviews
    where cid = ${cid} and not (scholarship_id = ${input.scholarshipId} and milestone = ${milestone})`;

  const [credential] = await sql<{ institution: string }[]>`
    select institution from students where address = ${s.student}`;

  const { extraction, extractor } = await extract(input.bytes, input.mime);
  const risk = scoreRisk(extraction, {
    expectedInstitution: credential?.institution ?? s.metadata?.institution ?? null,
    expectedStudentName: s.metadata?.studentName ?? null,
    milestoneTitle: s.metadata?.milestones[milestone]?.title ?? "",
    scholarshipCreatedAt: s.created_at,
    now: new Date(),
    duplicateOf: dupes.map((d) => ({ scholarshipId: Number(d.scholarship_id), milestone: d.idx })),
  });

  const [row] = await sql<{ created_at: Date }[]>`
    insert into proof_reviews (cid, scholarship_id, milestone, risk_score, recommendation, flags, extraction, extractor)
    values (${cid}, ${input.scholarshipId}, ${milestone}, ${risk.riskScore}, ${risk.recommendation},
            ${sql.json(risk.flags as never)}, ${sql.json(extraction as never)}, ${extractor})
    on conflict (cid, scholarship_id, milestone) do update set
      risk_score = excluded.risk_score, recommendation = excluded.recommendation,
      flags = excluded.flags, extraction = excluded.extraction, extractor = excluded.extractor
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
