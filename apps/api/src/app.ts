import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import type { Address } from "viem";
import { env } from "./env";
import { sql } from "./db/client";
import { publicClient, deployment, contracts } from "./lib/chain";
import { HttpError, getBlob, putBlob } from "./lib/storage";
import { issueNonce, requireAuth, requireVerifier, rolesOf, sessionAddress, signOut, verifySignIn } from "./lib/auth";
import { feed, getScholarship, listScholarships, reviewDTO, scholarshipDonors, stats, verifierQueue } from "./lib/queries";
import { reviewEnrolment, reviewProof } from "./ai/pipeline";
import { checkQuota, demoDecide, demoDonate, demoSubmitProof, relayerStatus } from "./lib/relayer";
import { syncIfStale, syncToHead } from "./indexer/sync";
import { ensureSchema } from "./db/migrate";
import { seedDemo } from "./lib/seed";

type Vars = { Variables: { address: Address } };
const app = new Hono<Vars>().basePath("/api");

app.use("*", secureHeaders());
app.use("*", cors({ origin: (o) => o, credentials: true }));
// A fresh database (new Neon branch, new preview) sets itself up on first request.
app.use("*", async (_c, next) => {
  await ensureSchema();
  await next();
});

/** Reads are fresh without a worker: kick an indexer pass (throttled) before answering. */
const fresh = async () => {
  await Promise.race([syncIfStale(), new Promise((r) => setTimeout(r, 1500))]);
};

const json = <T extends z.ZodType>(schema: T, body: unknown): z.infer<T> => {
  const r = schema.safeParse(body);
  if (!r.success) throw new HttpError(400, r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return r.data;
};

async function readUpload(c: { req: { parseBody: () => Promise<Record<string, unknown>> } }) {
  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File)) throw new HttpError(400, "Attach a file (field 'file')");
  return { body, bytes: new Uint8Array(await file.arrayBuffer()), mime: file.type || "application/octet-stream" };
}

// ---------------------------------------------------------------- meta

app.get("/health", async (c) => {
  const [head] = await Promise.all([publicClient.getBlockNumber(), sql`select 1`]);
  return c.json({ ok: true, chainId: env.CHAIN_ID, head: Number(head) });
});

app.get("/config", (c) =>
  c.json({
    chainId: env.CHAIN_ID,
    fundMeUp: contracts.fundMeUp.address,
    identity: contracts.identity.address,
    explorer: deployment.explorer ?? null,
    aiExtractor: env.ANTHROPIC_API_KEY ? "claude-opus-5-5" : "rules-v1",
  }),
);

// ---------------------------------------------------------------- read model

app.get("/stats", async (c) => {
  await fresh();
  return c.json(await stats(await publicClient.getBlockNumber()));
});

app.get("/scholarships", async (c) => {
  await fresh();
  const q = c.req.query();
  return c.json(
    await listScholarships({ status: q.status, student: q.student?.toLowerCase(), donor: q.donor?.toLowerCase() }),
  );
});

app.get("/scholarships/:id", async (c) => {
  await fresh();
  const id = Number(c.req.param("id"));
  const s = await getScholarship(id);
  if (!s) throw new HttpError(404, "Scholarship not found");
  const donors = await scholarshipDonors(id);
  return c.json({ ...s, donors: donors.map((d) => ({ ...d, first_at: d.first_at.toISOString() })) });
});

app.get("/feed", async (c) => {
  await fresh();
  const q = c.req.query();
  return c.json(
    await feed({
      scholarshipId: q.scholarship ? Number(q.scholarship) : undefined,
      actor: q.actor?.toLowerCase(),
      limit: q.limit ? Number(q.limit) : undefined,
    }),
  );
});

app.get("/leaderboard", async (c) => {
  await fresh();
  const rows = await sql<{ donor: string; total: string; scholarships: string }[]>`
    select donor, sum(amount)::text as total, count(*)::text as scholarships
    from contributions group by donor order by sum(amount) desc limit 20`;
  return c.json(rows.map((r) => ({ donor: r.donor, total: r.total, scholarships: Number(r.scholarships) })));
});

app.get("/files/:cid", async (c) => {
  const blob = await getBlob(c.req.param("cid"));
  if (!blob) throw new HttpError(404, "Not found");
  c.header("Cache-Control", "public, max-age=31536000, immutable"); // content-addressed
  c.header("Content-Type", blob.mime);
  return c.body(new Uint8Array(blob.bytes));
});

// ---------------------------------------------------------------- auth (SIWE)

app.get("/auth/nonce", async (c) => c.json({ nonce: await issueNonce() }));

app.post("/auth/verify", async (c) => {
  const { message, signature } = json(
    z.object({ message: z.string(), signature: z.string().regex(/^0x[0-9a-fA-F]+$/) }),
    await c.req.json(),
  );
  const address = await verifySignIn(c, message, signature as `0x${string}`);
  return c.json({ address, ...(await rolesOf(address)) });
});

app.post("/auth/logout", (c) => {
  signOut(c);
  return c.json({ ok: true });
});

app.get("/me", async (c) => {
  const address = await sessionAddress(c);
  if (!address) return c.json({ address: null });
  const [roles, [student], [application]] = await Promise.all([
    rolesOf(address),
    sql`select * from students where address = ${address}`,
    sql`select id, status, institution, program, ai_score, review, created_at from applications
        where address = ${address} order by created_at desc limit 1`,
  ]);
  return c.json({ address, ...roles, credential: student ?? null, application: application ?? null });
});

// ---------------------------------------------------------------- student

/** Upload scholarship metadata (title, story, milestone names); returns the ipfs:// URI. */
app.post("/metadata", requireAuth, async (c) => {
  const meta = json(
    z.object({
      title: z.string().min(4).max(90),
      story: z.string().min(20).max(2000),
      institution: z.string().min(2).max(120),
      program: z.string().min(2).max(120),
      studentName: z.string().min(2).max(80),
      location: z.string().max(80).optional(),
      milestones: z.array(z.object({ title: z.string().min(2).max(80), description: z.string().max(300) })).min(1).max(12),
    }),
    await c.req.json(),
  );
  const bytes = new TextEncoder().encode(JSON.stringify(meta));
  return c.json(await putBlob(bytes, "application/json", c.get("address")));
});

/** Enrolment application: document -> AI check -> verifier queue. */
app.post("/applications", requireAuth, async (c) => {
  const { body, bytes, mime } = await readUpload(c);
  const fields = json(
    z.object({ institution: z.string().min(2), program: z.string().min(2), studentName: z.string().min(2) }),
    body,
  );
  const blob = await putBlob(bytes, mime, c.get("address"));
  const review = await reviewEnrolment({ bytes, mime, ...fields });
  await sql`update applications set status = 'superseded' where address = ${c.get("address")} and status = 'pending'`;
  const [row] = await sql`
    insert into applications (address, institution, program, doc_cid, review, ai_score)
    values (${c.get("address")}, ${fields.institution}, ${fields.program}, ${blob.cid},
            ${sql.json({ ...review, studentName: fields.studentName } as never)}, ${review.aiScore})
    returning id, status, ai_score`;
  return c.json({ ...row, review });
});

/** Proof for the current milestone: stored + AI-reviewed. Student then calls submitProof(uri). */
app.post("/proofs", requireAuth, async (c) => {
  const { body, bytes, mime } = await readUpload(c);
  const scholarshipId = Number(body.scholarshipId);
  const [s] = await sql<{ student: string }[]>`select student from scholarships where id = ${scholarshipId}`;
  if (!s) throw new HttpError(404, "Scholarship not found");
  if (s.student !== c.get("address")) throw new HttpError(403, "Only the student can upload proof");
  return c.json(await reviewProof({ scholarshipId, bytes, mime, uploader: c.get("address") }));
});

// ---------------------------------------------------------------- verifier

app.get("/verifier/queue", async (c) => {
  await fresh();
  const [milestones, applications] = await Promise.all([
    verifierQueue(),
    sql`select a.id, a.address, a.institution, a.program, a.ai_score, a.review, a.doc_cid, a.created_at, b.mime
        from applications a join blobs b on b.cid = a.doc_cid
        where a.status = 'pending' order by a.created_at`,
  ]);
  return c.json({ milestones, applications });
});

app.post("/verifier/applications/:id/reject", requireAuth, requireVerifier, async (c) => {
  await sql`update applications set status = 'rejected' where id = ${Number(c.req.param("id"))}`;
  return c.json({ ok: true });
});

app.get("/reviews/:cid", async (c) => {
  const [r] = await sql`select r.*, b.mime from proof_reviews r left join blobs b on b.cid = r.cid where r.cid = ${c.req.param("cid")}
    order by r.created_at desc limit 1`;
  if (!r) throw new HttpError(404, "No review for this file");
  return c.json(reviewDTO(r as never));
});

// ---------------------------------------------------------------- gasless demo

app.get("/demo/status", async (c) => c.json(await relayerStatus()));

app.post("/demo/donate", async (c) => {
  const { scholarshipId, amount } = json(
    z.object({ scholarshipId: z.number().int().positive(), amount: z.string() }),
    await c.req.json(),
  );
  const log = await checkQuota(c, "donate");
  const tx = await demoDonate(scholarshipId, amount);
  await log(tx.hash);
  return c.json(tx);
});

app.post("/demo/proof", async (c) => {
  const { body, bytes, mime } = await readUpload(c);
  const scholarshipId = Number(body.scholarshipId);
  const log = await checkQuota(c, "proof");
  const review = await reviewProof({ scholarshipId, bytes, mime, uploader: "demo" });
  const tx = await demoSubmitProof(scholarshipId, review.uri);
  await log(tx.hash);
  return c.json({ ...tx, review });
});

app.post("/demo/decide", async (c) => {
  const { scholarshipId, decision, reason } = json(
    z.object({
      scholarshipId: z.number().int().positive(),
      decision: z.enum(["approve", "reject"]),
      reason: z.string().max(200).optional(),
    }),
    await c.req.json(),
  );
  const s = await getScholarship(scholarshipId);
  const current = s?.milestones[s.currentMilestone];
  if (!current || current.state !== "submitted") throw new HttpError(409, "No proof waiting for review");
  const log = await checkQuota(c, decision);
  const tx = await demoDecide(scholarshipId, decision, current.review?.riskScore ?? 0, reason);
  await log(tx.hash);
  return c.json(tx);
});

// ---------------------------------------------------------------- ops

/** Called by Vercel Cron / an uptime pinger; also usable manually. */
app.get("/cron/sync", async (c) => c.json({ applied: await syncToHead(20) }));

/** One-off: create the demo students and scholarships on a fresh deployment. */
app.post("/admin/seed", async (c) => {
  if (!env.ADMIN_TOKEN || c.req.header("authorization") !== `Bearer ${env.ADMIN_TOKEN}`) return c.json({ error: "Not found" }, 404);
  const log: string[] = [];
  const ids = await seedDemo({ force: c.req.query("force") === "1", log: (l) => log.push(l) });
  return c.json({ ids: ids.map(String), log });
});

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status as 400);
  const msg = (err as { shortMessage?: string }).shortMessage ?? err.message;
  console.error("[api]", err);
  return c.json({ error: env.NODE_ENV === "production" ? "Something went wrong" : msg }, 500);
});

export default app;
