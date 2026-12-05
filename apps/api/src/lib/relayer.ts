import { createHash } from "node:crypto";
import { parseEther, type Address, type Hex } from "viem";
import type { Context } from "hono";
import { sql } from "../db/client";
import { env } from "../env";
import { contracts, demoStudentAddresses, persona, publicClient, sendQueued, waitForTx, walletFor } from "./chain";
import { HttpError } from "./storage";
import { syncToHead } from "../indexer/sync";

/**
 * Gasless demo. A visitor with no wallet can play every role; the server signs real
 * testnet transactions with persona keys and pays the gas. Guard rails:
 *  - only scholarships owned by demo students can be driven this way
 *  - per-IP hourly quota, fixed small donation sizes
 *  - money released to demo students is swept back to the donor persona, so the
 *    demo keeps running on one faucet top-up
 */
export const DEMO_AMOUNTS = ["0.0001", "0.0002", "0.0004"] as const;

function ipHash(c: Context) {
  const ip =
    c.req.header("x-real-ip") ??
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
    "local";
  return createHash("sha256").update(ip + env.SESSION_SECRET).digest("hex").slice(0, 16);
}

export async function checkQuota(c: Context, action: string) {
  const h = ipHash(c);
  const [row] = await sql<{ n: string }[]>`
    select count(*)::text as n from demo_actions
    where ip_hash = ${h} and created_at > now() - interval '1 hour'`;
  if (Number(row!.n) >= env.DEMO_ACTIONS_PER_HOUR) {
    throw new HttpError(429, "Demo limit reached for this hour. Connect a wallet to keep going.");
  }
  return async (txHash: Hex) => {
    await sql`insert into demo_actions (ip_hash, action, tx_hash) values (${h}, ${action}, ${txHash})`;
  };
}

async function demoScholarship(id: number) {
  const [s] = await sql<{ student: string; status: string; goal: string; raised: string }[]>`
    select student, status, goal::text, raised::text from scholarships where id = ${id}`;
  if (!s) throw new HttpError(404, "Scholarship not found");
  const idx = demoStudentAddresses().indexOf(s.student as Address);
  if (idx < 0) throw new HttpError(403, "Only demo scholarships can be driven without a wallet");
  if (s.status !== "active") throw new HttpError(409, "Scholarship is not active");
  return { ...s, studentIndex: idx };
}

/** Send, wait for the receipt, and index it right away so the UI sees it at once. */
async function relay(account: ReturnType<typeof persona.donor>, write: (w: ReturnType<typeof walletFor>) => Promise<Hex>) {
  const hash = await sendQueued(account, () => write(walletFor(account)));
  const receipt = await waitForTx(hash);
  await syncToHead(3);
  return { hash, blockNumber: Number(receipt.blockNumber) };
}

export async function demoDonate(id: number, amount: string) {
  if (!DEMO_AMOUNTS.includes(amount as (typeof DEMO_AMOUNTS)[number])) {
    throw new HttpError(400, `Demo donations are ${DEMO_AMOUNTS.join(" / ")} ETH`);
  }
  const s = await demoScholarship(id);
  let value = parseEther(amount);
  const remaining = BigInt(s.goal) - BigInt(s.raised);
  if (remaining <= 0n) throw new HttpError(409, "This scholarship is fully funded");
  if (value > remaining) value = remaining;
  const donor = persona.donor();
  return relay(donor, (w) =>
    w.writeContract({ ...contracts.fundMeUp, functionName: "fund", args: [BigInt(id)], value, account: donor, chain: w.chain }),
  );
}

export async function demoSubmitProof(id: number, uri: string) {
  const s = await demoScholarship(id);
  const student = persona.student(s.studentIndex);
  return relay(student, (w) =>
    w.writeContract({ ...contracts.fundMeUp, functionName: "submitProof", args: [BigInt(id), uri], account: student, chain: w.chain }),
  );
}

export async function demoDecide(id: number, decision: "approve" | "reject", riskScore: number, reason?: string) {
  const s = await demoScholarship(id);
  const verifier = persona.verifier();
  const result = await relay(verifier, (w) =>
    decision === "approve"
      ? w.writeContract({ ...contracts.fundMeUp, functionName: "approveMilestone", args: [BigInt(id), Math.min(100, Math.max(0, Math.round(riskScore)))], account: verifier, chain: w.chain })
      : w.writeContract({ ...contracts.fundMeUp, functionName: "rejectMilestone", args: [BigInt(id), reason ?? "Proof did not meet requirements"], account: verifier, chain: w.chain }),
  );
  if (decision === "approve") void recycle(id, s.studentIndex).catch((e) => console.warn("[recycle]", e.message));
  return result;
}

/** Demo student withdraws its unlocked funds, then returns them to the donor persona. */
async function recycle(id: number, studentIndex: number) {
  const student = persona.student(studentIndex);
  const claimable = await publicClient.readContract({ ...contracts.fundMeUp, functionName: "claimable", args: [BigInt(id)] });
  if (claimable === 0n) return;
  await relay(student, (w) =>
    w.writeContract({ ...contracts.fundMeUp, functionName: "withdraw", args: [BigInt(id)], account: student, chain: w.chain }),
  );
  const balance = await publicClient.getBalance({ address: student.address });
  const reserve = parseEther("0.0001"); // keep gas money for future demo proofs
  if (balance > reserve) {
    const hash = await sendQueued(student, () =>
      walletFor(student).sendTransaction({ to: persona.donor().address, value: balance - reserve, account: student, chain: walletFor(student).chain }),
    );
    await waitForTx(hash);
  }
}

export async function relayerStatus() {
  const accounts = { verifier: persona.verifier(), donor: persona.donor() };
  const balances = await Promise.all(
    Object.values(accounts).map((a) => publicClient.getBalance({ address: a.address })),
  );
  return {
    verifier: { address: accounts.verifier.address, balance: balances[0]!.toString() },
    donor: { address: accounts.donor.address, balance: balances[1]!.toString() },
    students: demoStudentAddresses(),
    amounts: DEMO_AMOUNTS,
  };
}
