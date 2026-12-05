import { useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain, useChainId } from "wagmi";
import { useMe, useSignIn } from "../lib/hooks";
import { short } from "../lib/format";
import { activeChain } from "../lib/wagmi";
import { api } from "../lib/api";
import { useQueryClient } from "@tanstack/react-query";

export function WalletButton({ requireSignIn = false }: { requireSignIn?: boolean }) {
  const { address, isConnected } = useConnection();
  const connectors = useConnectors();
  const connect = useConnect();
  const disconnect = useDisconnect();
  const chainId = useChainId();
  const switchChain = useSwitchChain();
  const { signedIn } = useMe();
  const signIn = useSignIn();
  const qc = useQueryClient();

  if (!isConnected) {
    const hasWallet = typeof window !== "undefined" && "ethereum" in window;
    return hasWallet ? (
      <button className="btn ghost small" onClick={() => connectors[0] && connect.mutate({ connector: connectors[0] })}>
        Connect wallet
      </button>
    ) : (
      <a className="btn ghost small" href="https://metamask.io/download/" target="_blank" rel="noreferrer">
        Get a wallet
      </a>
    );
  }
  if (chainId !== activeChain.id) {
    return (
      <button className="btn ghost small" onClick={() => switchChain.mutate({ chainId: activeChain.id })}>
        Switch to {activeChain.name}
      </button>
    );
  }
  if (requireSignIn && !signedIn) {
    return (
      <button className="btn money small" onClick={() => signIn.mutate()} disabled={signIn.isPending}>
        {signIn.isPending ? <span className="spinner" /> : null} Sign in with wallet
      </button>
    );
  }
  return (
    <button
      className="btn ghost small"
      title="Disconnect"
      onClick={async () => {
        await api.logout().catch(() => {});
        disconnect.mutate();
        qc.invalidateQueries({ queryKey: ["me"] });
      }}
    >
      <span className="dot" style={{ width: 8, height: 8, borderRadius: 9, background: signedIn ? "var(--ok)" : "var(--ink-3)" }} />
      {short(address)}
    </button>
  );
}
