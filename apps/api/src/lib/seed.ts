import { parseEther, formatEther, type Address } from "viem";
import { ensureSchema } from "../db/migrate";
import { sql } from "../db/client";
import { contracts, persona, publicClient, waitForTx, walletFor, DEMO_STUDENT_COUNT } from "../lib/chain";
import { putBlob } from "../lib/storage";
import { reviewProof } from "../ai/pipeline";
import { syncToHead } from "../indexer/sync";
import { DEMO_STUDENTS, SAMPLE_DOCS } from "../scripts/demo-data";

/**
 * Seeds demo scholarships in different lifecycle stages. Works on anvil and on Base
 * Sepolia (amounts are tiny). Safe to re-run: skips if scholarships already exist.
 * Requires the verifier persona to hold VERIFIER_ROLE on both contracts (Deploy.s.sol
 * deploys from it).
 */
export async function seedDemo({ force = false, log = console.log }: { force?: boolean; log?: (line: string) => void } = {}): Promise<bigint[]> {
  await ensureSchema();
  await syncToHead(1000);

  const [row] = await sql<{ n: string }[]>`select count(*)::text as n from scholarships`;
  const n = row?.n ?? "0";
  if (Number(n) > 0 && !force) {
    log(`already seeded (${n} scholarships)`);
    return [];
  }

  const verifier = persona.verifier();
  const donor = persona.donor();
  const vw = walletFor(verifier);
  log(`verifier ${verifier.address} ${formatEther(await publicClient.getBalance({ address: verifier.address }))} ETH`);

  async function send(hashP: Promise<`0x${string}`>, label: string) {
    const hash = await hashP;
    await waitForTx(hash);
    log(`  ${label.padEnd(44)} ${hash}`);
  }

  // 1. gas for personas
  const topUp = async (to: Address, min: string) => {
    const bal = await publicClient.getBalance({ address: to });
    if (bal < parseEther(min)) await send(vw.sendTransaction({ to, value: parseEther(min) - bal, account: verifier, chain: vw.chain }), `top up ${to.slice(0, 8)}`);
  };
  await topUp(donor.address, "0.008");
  for (let i = 0; i < DEMO_STUDENT_COUNT; i++) await topUp(persona.student(i).address, "0.0003");

  // 2. soulbound credentials
  for (let i = 0; i < DEMO_STUDENT_COUNT; i++) {
    const s = DEMO_STUDENTS[i]!;
    const addr = persona.student(i).address;
    const ok = await publicClient.readContract({ ...contracts.identity, functionName: "isVerified", args: [addr] });
    if (!ok) await send(vw.writeContract({ ...contracts.identity, functionName: "verify", args: [addr, s.institution, s.program, 90 + i], account: verifier, chain: vw.chain }), `verify ${s.studentName}`);
  }

  // 3. scholarships
  const ids: bigint[] = [];
  const block = await publicClient.getBlock();
  for (let i = 0; i < DEMO_STUDENT_COUNT; i++) {
    const { bps, goalEth, ...meta } = DEMO_STUDENTS[i]!;
    const { uri } = await putBlob(new TextEncoder().encode(JSON.stringify(meta)), "application/json", "seed");
    const st = persona.student(i);
    const w = walletFor(st);
    const deadline = Number(block.timestamp) + 300 * 86400;
    const { result } = await publicClient.simulateContract({ ...contracts.fundMeUp, functionName: "createScholarship", args: [parseEther(goalEth), deadline, bps, uri], account: st });
    await send(w.writeContract({ ...contracts.fundMeUp, functionName: "createScholarship", args: [parseEther(goalEth), deadline, bps, uri], account: st, chain: w.chain }), `create #${result} ${meta.studentName}`);
    ids.push(result);
  }

  // 4. donations
  const dw = walletFor(donor);
  const gifts: [number, string][] = [[0, "0.0016"], [0, "0.0008"], [1, "0.0014"], [2, "0.0012"], [3, "0.002"]];
  for (const [i, eth] of gifts) {
    await send(dw.writeContract({ ...contracts.fundMeUp, functionName: "fund", args: [ids[i]!], value: parseEther(eth), account: donor, chain: dw.chain }), `fund #${ids[i]} ${eth} ETH`);
  }
  await syncToHead(100);

  // 5. lifecycle: proofs + decisions, run through the real AI pipeline
  async function proof(i: number, doc: keyof typeof SAMPLE_DOCS) {
    const st = persona.student(i);
    const w = walletFor(st);
    const review = await reviewProof({ scholarshipId: Number(ids[i]), bytes: SAMPLE_DOCS[doc]!.pdf(), mime: "application/pdf", uploader: "seed" });
    await send(w.writeContract({ ...contracts.fundMeUp, functionName: "submitProof", args: [ids[i]!, review.uri], account: st, chain: w.chain }), `proof #${ids[i]} risk=${review.riskScore}`);
    await syncToHead(10);
    return review;
  }
  const approve = async (i: number, risk: number) =>
    send(vw.writeContract({ ...contracts.fundMeUp, functionName: "approveMilestone", args: [ids[i]!, risk], account: verifier, chain: vw.chain }), `approve #${ids[i]}`);

  // Priya: milestone 1 approved, milestone 2 awaiting proof (demo visitor can submit)
  const r0 = await proof(0, "fee-receipt-iit-madras.pdf");
  await approve(0, r0.riskScore);
  // Kavya: submitted another college's receipt; the AI flags the institution mismatch,
  // the verifier rejects it, and she can resubmit
  await proof(3, "fee-receipt-iit-madras.pdf");
  await send(vw.writeContract({ ...contracts.fundMeUp, functionName: "rejectMilestone", args: [ids[3]!, "Receipt is from a different institution"], account: verifier, chain: vw.chain }), `reject #${ids[3]}`);
  // Arjun: proof submitted, sitting in the verifier queue
  await proof(1, "hostel-receipt-nit-trichy.pdf");
  // Fatima: just funded, nothing submitted yet

  await syncToHead(100);
  log(`seeded ${ids.map(String).join(", ")}`);
  return ids;
}
