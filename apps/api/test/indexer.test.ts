import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseEther } from "viem";
import { sql } from "../src/db/client";
import { migrate } from "../src/db/migrate";
import { contracts, persona, publicClient } from "../src/lib/chain";
import { syncToHead } from "../src/indexer/sync";
import { project, type DecodedEvent } from "../src/indexer/project";
import { createScholarship, write } from "./helpers";

const STATUS = ["none", "active", "completed", "cancelled"];

/** The read model must equal what the contract itself reports, field for field. */
async function assertMatchesChain(id: bigint) {
  const s = await publicClient.readContract({ ...contracts.fundMeUp, functionName: "getScholarship", args: [id] });
  const ms = await publicClient.readContract({ ...contracts.fundMeUp, functionName: "getMilestones", args: [id] });
  const [row] = await sql`select * from scholarships where id = ${id.toString()}`;
  expect(row).toBeDefined();
  expect({
    student: row!.student,
    goal: row!.goal,
    raised: row!.raised,
    withdrawn: row!.withdrawn,
    refunded: row!.refunded,
    status: row!.status,
    current: row!.current_milestone,
    bps: row!.approved_bps,
  }).toEqual({
    student: s.student.toLowerCase(),
    goal: s.goal.toString(),
    raised: s.raised.toString(),
    withdrawn: s.withdrawn.toString(),
    refunded: s.refunded.toString(),
    status: STATUS[s.status],
    current: s.currentMilestone,
    bps: s.approvedBps,
  });
  const rows = await sql`select state, risk_score from milestones where scholarship_id = ${id.toString()} order by idx`;
  expect(rows.map((r) => r.state)).toEqual(ms.map((m) => ["pending", "submitted", "approved", "rejected"][m.state]));
}

describe("indexer", () => {
  const ids: bigint[] = [];

  beforeAll(async () => {
    await migrate();
    const donor = persona.donor();
    const v = persona.verifier();
    // A: two milestones approved, student withdraws
    ids.push(await createScholarship(0, "1"));
    await write(donor, "fund", [ids[0]], parseEther("0.6"));
    await write(v, "fund", [ids[0]], parseEther("0.4"));
    for (let k = 0; k < 2; k++) {
      await write(persona.student(0), "submitProof", [ids[0], `ipfs://proof-${k}`]);
      await write(v, "approveMilestone", [ids[0], 10 + k]);
    }
    await write(persona.student(0), "withdraw", [ids[0]]);
    // B: reject then cancel then refunds
    ids.push(await createScholarship(1, "0.5", [10000]));
    await write(donor, "fund", [ids[1]], parseEther("0.3"));
    await write(persona.student(1), "submitProof", [ids[1], "ipfs://bad"]);
    await write(v, "rejectMilestone", [ids[1], "blurry"]);
    await write(v, "cancel", [ids[1], "fraud"]);
    await write(donor, "refund", [ids[1]]);
    // C: completed
    ids.push(await createScholarship(2, "0.2", [6000, 4000]));
    await write(donor, "fund", [ids[2]], parseEther("0.2"));
    for (let k = 0; k < 2; k++) {
      await write(persona.student(2), "submitProof", [ids[2], `ipfs://c-${k}`]);
      await write(v, "approveMilestone", [ids[2], 0]);
    }
    await syncToHead(100);
  });

  afterAll(() => sql.end());

  it("projects every scholarship exactly as the contract reports it", async () => {
    for (const id of ids) await assertMatchesChain(id);
  });

  it("is idempotent: syncing again applies nothing new", async () => {
    expect(await syncToHead(10)).toBe(0);
    for (const id of ids) await assertMatchesChain(id);
  });

  it("records the reject reason and refund in the read model", async () => {
    const [m] = await sql`select reject_reason from milestones where scholarship_id = ${ids[1]!.toString()}`;
    expect(m!.reject_reason).toBe("blurry");
    const [c] = await sql`select refunded from contributions where scholarship_id = ${ids[1]!.toString()}`;
    expect(c!.refunded).toBe(true);
  });

  it("rebuilds identical state by replaying chain_events (event sourcing)", async () => {
    const snapshot = async () => ({
      s: await sql`select id, raised, withdrawn, refunded, status, current_milestone, approved_bps, donor_count from scholarships order by id`,
      m: await sql`select scholarship_id, idx, state, risk_score, proof_uri, reject_reason from milestones order by 1, 2`,
      c: await sql`select scholarship_id, donor, amount, refunded from contributions order by 1, 2`,
    });
    const before = await snapshot();
    await sql.begin(async (tx) => {
      await tx`truncate contributions, milestones, scholarships, students`;
      const events = await tx`select * from chain_events order by block_number, log_index`;
      for (const e of events) {
        await project(tx as never, {
          blockNumber: BigInt(e.block_number),
          logIndex: e.log_index,
          txHash: e.tx_hash,
          blockTime: e.block_time,
          contract: e.contract,
          name: e.name,
          args: e.args,
        } as DecodedEvent);
      }
    });
    expect(await snapshot()).toEqual(before);
  });
});
