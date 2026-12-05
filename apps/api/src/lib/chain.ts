import {
  createPublicClient,
  createWalletClient,
  http,
  type Account,
  type Address,
  type Hex,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { fundMeUpAbi, studentIdentityAbi, getDeployment } from "@fundmeup/shared";
import { env } from "../env";

export const deployment = getDeployment(env.CHAIN_ID);
export const chain = deployment.chain;

export const publicClient = createPublicClient({
  chain,
  transport: http(env.RPC_URL, { batch: true, retryCount: 3 }),
});

export const contracts = {
  fundMeUp: { address: deployment.fundMeUp, abi: fundMeUpAbi },
  identity: { address: deployment.identity, abi: studentIdentityAbi },
} as const;

/**
 * Demo personas, derived from one mnemonic so they can be re-created anywhere:
 *   0 verifier / relayer   1 donor   2.. demo students
 * They exist so a visitor without a wallet can drive every role with real testnet txs.
 */
export const persona = {
  verifier: () => mnemonicToAccount(env.DEMO_MNEMONIC, { addressIndex: 0 }),
  donor: () => mnemonicToAccount(env.DEMO_MNEMONIC, { addressIndex: 1 }),
  student: (i: number) => mnemonicToAccount(env.DEMO_MNEMONIC, { addressIndex: 2 + i }),
};
export const DEMO_STUDENT_COUNT = 4;

export const demoStudentAddresses = (): Address[] =>
  Array.from({ length: DEMO_STUDENT_COUNT }, (_, i) => persona.student(i).address.toLowerCase() as Address);

export const walletFor = (account: Account) =>
  createWalletClient({ account, chain, transport: http(env.RPC_URL) });

/**
 * Nonce-safe sender: serialises txs per account so concurrent demo clicks from the
 * same persona don't collide on nonces.
 */
const queues = new Map<string, Promise<unknown>>();
export function sendQueued<T>(account: Account, fn: () => Promise<T>): Promise<T> {
  const key = account.address;
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  queues.set(key, next);
  return next;
}

export async function waitForTx(hash: Hex) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 });
  if (receipt.status !== "success") throw new Error(`tx ${hash} reverted`);
  return receipt;
}
