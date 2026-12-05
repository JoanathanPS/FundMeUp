import { useState } from "react";
import { parseEther } from "viem";
import { useConnection } from "wagmi";
import { fundMeUpAbi } from "@fundmeup/shared";
import { api } from "../lib/api";
import type { ScholarshipDTO } from "@fundmeup/shared";
import { eth, money } from "../lib/format";
import { useChainName, useDemoAction, useWalletTx } from "../lib/hooks";
import { WalletButton } from "./WalletButton";

const DEMO_AMOUNTS = ["0.0001", "0.0002", "0.0004"];

export function DonatePanel({ s, onDonated }: { s: ScholarshipDTO; onDonated?: () => void }) {
  const chainName = useChainName();
  const m = money(s);
  const [mode, setMode] = useState<"demo" | "wallet">(s.isDemo ? "demo" : "wallet");
  const [amount, setAmount] = useState(DEMO_AMOUNTS[1]!);
  const { isConnected } = useConnection();
  const demo = useDemoAction((a: string) => api.demoDonate(s.id, a), "Donation");
  const tx = useWalletTx();
  const open = s.status === "active" && m.remaining > 0n && new Date(s.deadline) > new Date();
  const first = s.milestones[0];

  if (!open) {
    return (
      <div className="sheet pad stack">
        <h3>{s.status === "completed" ? "Fully released" : s.status === "cancelled" ? "Cancelled" : "Fully funded"}</h3>
        <p className="muted small">
          {s.status === "cancelled"
            ? "Donors can claim back everything that wasn't released."
            : "This scholarship isn't taking donations any more. The ledger below shows where every rupee-equivalent went."}
        </p>
      </div>
    );
  }

  const busy = demo.isPending || tx.isPending;
  const donate = () => {
    if (mode === "demo") demo.mutate(amount, { onSuccess: onDonated });
    else
      tx.mutate(
        {
          label: "Donation",
          write: (cfg) => ({ address: cfg.fundMeUp, abi: fundMeUpAbi, functionName: "fund", args: [BigInt(s.id)], value: parseEther(amount) }),
        },
        { onSuccess: onDonated },
      );
  };

  return (
    <div className="sheet pad stack donate" style={{ ["--stack" as string]: "16px" }}>
      <div>
        <h3>Fund {s.metadata?.studentName.split(" ")[0] ?? "this student"}</h3>
        <p className="small muted" style={{ marginTop: 6 }}>
          {eth(m.remaining)} ETH still needed. Your gift waits in escrow and only moves when a milestone is approved
          {first ? `, starting with "${first.title}"` : ""}.
        </p>
      </div>

      {s.isDemo && (
        <div className="segmented" role="group" aria-label="How to pay">
          <button aria-pressed={mode === "demo"} onClick={() => setMode("demo")}>No wallet</button>
          <button aria-pressed={mode === "wallet"} onClick={() => setMode("wallet")}>My wallet</button>
        </div>
      )}

      {mode === "demo" ? (
        <>
          <div className="amounts" role="radiogroup" aria-label="Amount">
            {DEMO_AMOUNTS.map((a) => (
              <button key={a} role="radio" aria-checked={amount === a} onClick={() => setAmount(a)}>
                {a}<span> ETH</span>
              </button>
            ))}
          </div>
          <p className="tiny faint">We send a real transaction on {chainName} from a demo donor account and pay the gas. Testnet money, nothing to set up.</p>
        </>
      ) : (
        <>
          <div className="field">
            <label htmlFor="amt">Amount (ETH)</label>
            <input id="amt" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />
          </div>
          {!isConnected && <WalletButton />}
        </>
      )}

      <button className="btn money block" onClick={donate} disabled={busy || (mode === "wallet" && !isConnected) || !Number(amount)}>
        {busy ? <><span className="spinner" /> Waiting for the block…</> : `Put ${amount} ETH in escrow`}
      </button>
    </div>
  );
}
