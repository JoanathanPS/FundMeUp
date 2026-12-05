import { decodeEventLog, type Log } from "viem";
import { fundMeUpAbi, studentIdentityAbi } from "@fundmeup/shared";
import { sql } from "../db/client";
import { env } from "../env";
import { contracts, deployment, publicClient } from "../lib/chain";
import { feedColumns, project, type DecodedEvent } from "./project";

/** Events that matter to the product. Transfer/Locked/RoleGranted etc. are skipped. */
const TRACKED = new Set([
  "ScholarshipCreated",
  "Funded",
  "ProofSubmitted",
  "MilestoneApproved",
  "MilestoneRejected",
  "ScholarshipCompleted",
  "ScholarshipCancelled",
  "Withdrawn",
  "Refunded",
  "StudentVerified",
  "VerificationRevoked",
]);

const LOCK_KEY = 0x464d55; // pg advisory lock id ("FMU")

const BASE_SEPOLIA = 84532;
const rangeMax = env.LOG_RANGE_MAX ?? (env.CHAIN_ID === BASE_SEPOLIA ? 200n : env.LOG_CHUNK);

/** Split [from, to] into windows of at most `size` blocks. */
export function windows(from: bigint, to: bigint, size: bigint): [bigint, bigint][] {
  if (size < 1n) throw new Error("window size must be positive");
  const out: [bigint, bigint][] = [];
  for (let a = from; a <= to; a += size) out.push([a, a + size - 1n < to ? a + size - 1n : to]);
  return out;
}

/**
 * eth_getLogs over [from, to], split into RPC-sized windows fetched with bounded
 * concurrency. Results come back in block order; any failed window fails the whole
 * range, so the caller's transaction rolls back and the cursor never skips blocks.
 */
async function getLogsRange(from: bigint, to: bigint) {
  const parts = windows(from, to, rangeMax);
  const results: Log[][] = new Array(parts.length);
  let next = 0;
  const worker = async () => {
    while (next < parts.length) {
      const i = next++;
      const [a, b] = parts[i]!;
      results[i] = await publicClient.getLogs({
        address: [contracts.fundMeUp.address, contracts.identity.address],
        fromBlock: a,
        toBlock: b,
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(env.LOG_CONCURRENCY, parts.length) }, worker));
  return results.flat();
}

function decode(log: Log): Omit<DecodedEvent, "blockTime"> | null {
  const isFmu = log.address.toLowerCase() === contracts.fundMeUp.address.toLowerCase();
  try {
    const { eventName, args } = decodeEventLog({
      abi: isFmu ? fundMeUpAbi : studentIdentityAbi,
      data: log.data,
      topics: log.topics,
    });
    if (!TRACKED.has(eventName)) return null;
    return {
      blockNumber: log.blockNumber!,
      logIndex: log.logIndex!,
      txHash: log.transactionHash!,
      contract: isFmu ? "fundMeUp" : "identity",
      name: eventName,
      args: args as Record<string, unknown>,
    };
  } catch {
    return null;
  }
}

const jsonSafe = (args: Record<string, unknown>) =>
  JSON.parse(JSON.stringify(args, (_, v) => (typeof v === "bigint" ? v.toString() : v)));

export type SyncResult = { from: bigint; to: bigint; events: number; head: bigint; caughtUp: boolean };

/**
 * One indexer pass: fetch logs for the next block range, append them to chain_events,
 * project the new ones, advance the cursor. Everything happens in one transaction under
 * an advisory lock, so concurrent callers (cron, request-triggered syncs, the relayer)
 * can't double-apply. Safe to call as often as you like.
 */
export async function syncOnce(opts: { wait?: boolean } = {}): Promise<SyncResult | null> {
  return sql.begin(async (tx) => {
    if (opts.wait) {
      await tx`select pg_advisory_xact_lock(${LOCK_KEY})`;
    } else {
      const [locked] = await tx<{ ok: boolean }[]>`select pg_try_advisory_xact_lock(${LOCK_KEY}) as ok`;
      if (!locked?.ok) return null;
    }

    // read head after taking the lock, so a waiting caller sees blocks mined meanwhile
    const head = (await publicClient.getBlockNumber({ cacheTime: 0 })) - BigInt(env.CONFIRMATIONS);
    const [state] = await tx<{ last_block: bigint; chain_id: number }[]>`
      select last_block, chain_id from indexer_state where id = 1`;
    if (state && state.chain_id !== env.CHAIN_ID) {
      throw new Error(`DB indexed chain ${state.chain_id}, configured ${env.CHAIN_ID}`);
    }
    const from = state ? BigInt(state.last_block) + 1n : deployment.startBlock;
    if (from > head) return { from, to: head, events: 0, head, caughtUp: true };
    const to = head - from + 1n > env.LOG_CHUNK ? from + env.LOG_CHUNK - 1n : head;

    const logs = await getLogsRange(from, to);
    const decoded = logs.map(decode).filter((e) => e !== null);

    // One timestamp lookup per distinct block (batched by the http transport).
    const blockNums = [...new Set(decoded.map((e) => e.blockNumber))];
    const blocks = await Promise.all(blockNums.map((n) => publicClient.getBlock({ blockNumber: n })));
    const timeOf = new Map(blocks.map((b) => [b.number, new Date(Number(b.timestamp) * 1000)]));

    let applied = 0;
    for (const raw of decoded) {
      const e: DecodedEvent = { ...raw, blockTime: timeOf.get(raw.blockNumber)! };
      const { scholarshipId, actor, amount } = feedColumns(e);
      const inserted = await tx`
        insert into chain_events (block_number, log_index, tx_hash, block_time, contract, name,
                                  scholarship_id, actor, amount, args)
        values (${e.blockNumber.toString()}, ${e.logIndex}, ${e.txHash}, ${e.blockTime}, ${e.contract},
                ${e.name}, ${scholarshipId}, ${actor}, ${amount}, ${tx.json(jsonSafe(e.args))})
        on conflict do nothing returning 1`;
      if (inserted.length) {
        await project(tx, e);
        applied++;
      }
    }

    await tx`
      insert into indexer_state (id, chain_id, last_block) values (1, ${env.CHAIN_ID}, ${to.toString()})
      on conflict (id) do update set last_block = excluded.last_block, updated_at = now()`;
    return { from, to, events: applied, head, caughtUp: to >= head };
  });
}

/**
 * Loop until caught up (bounded). Waits for the lock, so after a relayed tx the caller
 * knows the read model includes it. Background passes use `wait: false` and skip if busy.
 */
export async function syncToHead(maxPasses = 50, wait = true) {
  let total = 0;
  for (let i = 0; i < maxPasses; i++) {
    const r = await syncOnce({ wait });
    if (!r) return total; // someone else holds the lock
    total += r.events;
    if (r.caughtUp) return total;
  }
  return total;
}

let lastSync = 0;
let inflight: Promise<unknown> | null = null;
/**
 * Read-path freshness without a long-running worker (serverless friendly): API reads
 * call this; at most one pass per SYNC_INTERVAL_MS per instance.
 */
export function syncIfStale(): Promise<unknown> {
  if (inflight) return inflight;
  if (Date.now() - lastSync < env.SYNC_INTERVAL_MS) return Promise.resolve();
  lastSync = Date.now();
  inflight = syncToHead(10, false)
    .catch((err) => console.error("[indexer]", err))
    .finally(() => (inflight = null));
  return inflight;
}
