import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSiweMessage } from "viem/siwe";
import { mnemonicToAccount } from "viem/accounts";
import app from "../src/app";
import { sql } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { backfillChecks } from "../src/ai/pipeline";
import { syncToHead } from "../src/indexer/sync";
import { SAMPLE_DOCS } from "../src/scripts/demo-data";
import { createScholarship } from "./helpers";

const req = (path: string, init?: RequestInit) => app.request(`http://localhost/api${path}`, init);

async function signIn(index: number) {
  const account = mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: index });
  const { nonce } = (await (await req("/auth/nonce")).json()) as { nonce: string };
  const message = createSiweMessage({
    address: account.address,
    chainId: 31337,
    domain: "localhost",
    nonce,
    uri: "http://localhost",
    version: "1",
  });
  const signature = await account.signMessage({ message });
  const res = await req("/auth/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, signature }),
  });
  return { res, cookie: res.headers.get("set-cookie")!.split(";")[0]!, account };
}

describe("api", () => {
  let demoId: bigint;

  beforeAll(async () => {
    await migrate();
    demoId = await createScholarship(3, "0.01", [5000, 5000]); // demo student 3 => demo scholarship
    await syncToHead(100);
  });
  afterAll(() => sql.end());

  it("signs in with Ethereum and reports on-chain roles", async () => {
    const { res, cookie } = await signIn(0);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ isVerifier: true });
    const me = await (await req("/me", { headers: { cookie } })).json();
    expect(me.address).toBe(mnemonicToAccount("test test test test test test test test test test test junk").address.toLowerCase());
  });

  it("rejects a replayed nonce", async () => {
    const account = mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: 9 });
    const { nonce } = (await (await req("/auth/nonce")).json()) as { nonce: string };
    const message = createSiweMessage({ address: account.address, chainId: 31337, domain: "localhost", nonce, uri: "http://localhost", version: "1" });
    const signature = await account.signMessage({ message });
    const body = JSON.stringify({ message, signature });
    const headers = { "content-type": "application/json" };
    expect((await req("/auth/verify", { method: "POST", headers, body })).status).toBe(200);
    expect((await req("/auth/verify", { method: "POST", headers, body })).status).toBe(401);
  });

  it("requires a session to upload metadata", async () => {
    const res = await req("/metadata", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    expect(res.status).toBe(401);
  });

  it("runs a full gasless demo loop: donate -> proof (AI) -> approve", async () => {
    const donate = await req("/demo/donate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scholarshipId: Number(demoId), amount: "0.0004" }),
    });
    expect(donate.status).toBe(200);
    expect((await donate.json()).hash).toMatch(/^0x/);

    const form = new FormData();
    form.append("scholarshipId", String(demoId));
    form.append("file", new File([Buffer.from(SAMPLE_DOCS["fee-receipt-iit-madras.pdf"]!.pdf())], "r.pdf", { type: "application/pdf" }));
    const proof = await req("/demo/proof", { method: "POST", body: form });
    expect(proof.status).toBe(200);
    const { review } = await proof.json();
    expect(review.extraction.institution).toMatch(/MADRAS/);

    const decide = await req("/demo/decide", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scholarshipId: Number(demoId), decision: "approve" }),
    });
    expect(decide.status).toBe(200);

    const s = await (await req(`/scholarships/${demoId}`)).json();
    expect(s.raised).toBe("400000000000000");
    expect(s.milestones[0].state).toBe("approved");
    expect(s.milestones[0].review.cid).toBeDefined();
    const feed = await (await req(`/feed?scholarship=${demoId}`)).json();
    expect(feed.map((e: { name: string }) => e.name)).toEqual(
      expect.arrayContaining(["ScholarshipCreated", "Funded", "ProofSubmitted", "MilestoneApproved"]),
    );
  });

  it("stores every check with the review, and backfills old reviews without blaming the original for a later copy", async () => {
    const s = await (await req(`/scholarships/${demoId}`)).json();
    const review = s.milestones[0].review;
    expect(review.checks.length).toBeGreaterThanOrEqual(6);
    // a legacy row (no checks), and a later submission of the very same file elsewhere
    const other = Number(await createScholarship(4, "0.01", [10000]));
    await syncToHead(100);
    await sql`update proof_reviews set checks = '[]'::jsonb where cid = ${review.cid} and scholarship_id = ${Number(demoId)}`;
    await sql`insert into proof_reviews (cid, scholarship_id, milestone, risk_score, recommendation, flags, extraction, extractor, created_at)
      values (${review.cid}, ${other}, 7, 60, 'reject',
              ${sql.json([{ code: "DUPLICATE_DOCUMENT", severity: "high", weight: 60, message: "reused" }] as never)},
              ${sql.json(review.extraction as never)}, 'rules-v1', now() + interval '1 hour')`;
    await backfillChecks();
    const [orig] = await sql<{ checks: { code: string; status: string }[] }[]>`
      select checks from proof_reviews where cid = ${review.cid} and scholarship_id = ${Number(demoId)}`;
    const [copy] = await sql<{ checks: { code: string; status: string; detail: string }[] }[]>`
      select checks from proof_reviews where cid = ${review.cid} and scholarship_id = ${other} and milestone = 7`;
    expect(orig!.checks.find((c) => c.code === "DUPLICATE_DOCUMENT")!.status).toBe("pass");
    expect(copy!.checks.find((c) => c.code === "DUPLICATE_DOCUMENT")).toMatchObject({ status: "fail", detail: "reused" });
    await sql`delete from proof_reviews where scholarship_id = ${other} and milestone = 7`;
  });

  it("refuses to drive non-demo scholarships without a wallet", async () => {
    const realId = await createScholarship(7, "0.01", [10000]); // index 9 is not a demo persona
    await syncToHead(10);
    const res = await req("/demo/donate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scholarshipId: Number(realId), amount: "0.0004" }),
    });
    expect(res.status).toBe(403);
  });

  it("serves uploaded files by CID with immutable caching", async () => {
    const s = await (await req(`/scholarships/${demoId}`)).json();
    const cid = s.metadataUri.slice(7);
    const res = await req(`/files/${cid}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("immutable");
  });
});
