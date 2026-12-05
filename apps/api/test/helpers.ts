import { parseEther, type Address } from "viem";
import { contracts, persona, publicClient, walletFor, waitForTx } from "../src/lib/chain";
import { putBlob } from "../src/lib/storage";

type Acc = ReturnType<typeof persona.donor>;

export async function write(account: Acc, functionName: string, args: unknown[], value?: bigint) {
  const w = walletFor(account);
  const hash = await w.writeContract({ ...contracts.fundMeUp, functionName, args, value, account, chain: w.chain } as never);
  return waitForTx(hash);
}

export async function verifyStudent(i: number, institution = "IIT Madras") {
  const st = persona.student(i).address;
  const ok = await publicClient.readContract({ ...contracts.identity, functionName: "isVerified", args: [st] });
  if (ok) return;
  const v = persona.verifier();
  const w = walletFor(v);
  await waitForTx(await w.writeContract({ ...contracts.identity, functionName: "verify", args: [st, institution, "CS", 90], account: v, chain: w.chain }));
}

export async function createScholarship(i: number, goalEth = "1", bps = [5000, 3000, 2000]) {
  await verifyStudent(i);
  const meta = {
    title: `Test scholarship ${i}`,
    story: "A story long enough to pass validation.",
    institution: "IIT Madras",
    program: "CS",
    studentName: "Test Student",
    milestones: bps.map((_, k) => ({ title: `Semester ${k + 1} fees`, description: "" })),
  };
  const { uri } = await putBlob(new TextEncoder().encode(JSON.stringify(meta)), "application/json");
  const st = persona.student(i);
  const block = await publicClient.getBlock();
  const args = [parseEther(goalEth), Number(block.timestamp) + 30 * 86400, bps, uri] as const;
  const { result } = await publicClient.simulateContract({ ...contracts.fundMeUp, functionName: "createScholarship", args, account: st });
  await write(st, "createScholarship", [...args]);
  return result;
}

export const addr = (a: Address) => a.toLowerCase();
