import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useConnection, usePublicClient, useWalletClient } from "wagmi";
import { createSiweMessage } from "viem/siwe";
import type { Abi } from "viem";
import { api, ApiError, type Config } from "./api";
import { activeChain } from "./wagmi";
import { useToast } from "./toast";

export const useConfig = () => useQuery({ queryKey: ["config"], queryFn: api.config, staleTime: Infinity });

export function TxLink({ hash, label = "View transaction" }: { hash: string; label?: string }) {
  const { data: cfg } = useConfig();
  if (!cfg?.explorer) return <span className="faint">tx {hash.slice(0, 10)}…</span>;
  return (
    <a href={`${cfg.explorer}/tx/${hash}`} target="_blank" rel="noreferrer">
      {label}
    </a>
  );
}

export function AddressLink({ address, children }: { address: string; children?: React.ReactNode }) {
  const { data: cfg } = useConfig();
  const text = children ?? `${address.slice(0, 6)}…${address.slice(-4)}`;
  if (!cfg?.explorer) return <span className="addr">{text}</span>;
  return (
    <a className="addr" href={`${cfg.explorer}/address/${address}`} target="_blank" rel="noreferrer">
      {text}
    </a>
  );
}

/** After any on-chain change, refetch everything the indexer feeds. */
export function useRefreshAll() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "config" });
}

export function useMe() {
  const { address } = useConnection();
  const me = useQuery({ queryKey: ["me", address], queryFn: api.me });
  const sessionMatches = !!address && me.data?.address === address.toLowerCase();
  return { ...me, address, signedIn: sessionMatches };
}

/** Sign-In with Ethereum: nonce from the API, EIP-4361 message signed by the wallet. */
export function useSignIn() {
  const { data: wallet } = useWalletClient();
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async () => {
      if (!wallet) throw new Error("Connect a wallet first");
      const { nonce } = await api.nonce();
      const message = createSiweMessage({
        address: wallet.account.address,
        chainId: activeChain.id,
        domain: window.location.host,
        nonce,
        uri: window.location.origin,
        version: "1",
        statement: "Sign in to FundMeUp. This doesn't cost gas or move funds.",
      });
      const signature = await wallet.signMessage({ account: wallet.account, message });
      return api.verify(message, signature);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
    onError: (e) => toast({ title: "Sign-in failed", body: errorText(e), tone: "error" }),
  });
}

export function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  const err = e as { shortMessage?: string; message?: string };
  const msg = err.shortMessage ?? err.message ?? "Something went wrong";
  if (/user rejected|denied/i.test(msg)) return "You cancelled the request in your wallet.";
  return msg.split("\n")[0]!;
}

type Write = { address: `0x${string}`; abi: Abi; functionName: string; args?: readonly unknown[]; value?: bigint };

/**
 * Wallet transaction: send, wait for the receipt, toast with an explorer link, refresh
 * the read model. Contract errors surface as the custom error name from the ABI.
 */
export function useWalletTx() {
  const { data: wallet } = useWalletClient();
  const pub = usePublicClient();
  const toast = useToast();
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: async ({ write, label }: { write: (cfg: Config) => Write; label: string }) => {
      if (!wallet || !pub) throw new Error("Connect a wallet first");
      const cfg = await api.config();
      const w = write(cfg);
      const { request } = await pub.simulateContract({ ...w, account: wallet.account } as never);
      const hash = await wallet.writeContract(request as never);
      toast({ title: `${label}: sent`, body: <TxLink hash={hash} /> });
      const receipt = await pub.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transaction reverted");
      return { hash, label };
    },
    onSuccess: async ({ hash, label }) => {
      toast({ title: `${label}: confirmed`, body: <TxLink hash={hash} /> });
      // give the indexer a beat, then refresh twice to catch it
      setTimeout(refresh, 400);
      setTimeout(refresh, 2500);
    },
    onError: (e) => toast({ title: "Transaction failed", body: errorText(e), tone: "error" }),
  });
}

/** Gasless demo action through the API relayer. */
export function useDemoAction<A>(fn: (a: A) => Promise<{ hash: string }>, label: string) {
  const toast = useToast();
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      toast({ title: `${label}: confirmed on-chain`, body: <TxLink hash={r.hash} /> });
      refresh();
    },
    onError: (e) => toast({ title: `${label} failed`, body: errorText(e), tone: "error" }),
  });
}

/** Human name of the chain the API is pointed at. */
export function useChainName() {
  const { data: cfg } = useConfig();
  return cfg?.chainId === 84532 ? "Base Sepolia" : "the local test chain";
}
