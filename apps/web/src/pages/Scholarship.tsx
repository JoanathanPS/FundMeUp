import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useConnection } from "wagmi";
import { fundMeUpAbi, type MilestoneDTO } from "@fundmeup/shared";
import { api } from "../lib/api";
import { dateShort, eth, money, pct, short } from "../lib/format";
import { AddressLink, TxLink, useWalletTx } from "../lib/hooks";
import { Jars } from "../components/Jars";
import { Ledger } from "../components/Ledger";
import { DonatePanel } from "../components/DonatePanel";
import { ProofPanel } from "../components/ProofPanel";
import { RiskReport } from "../components/RiskReport";

const STATE: Record<MilestoneDTO["state"], [string, string]> = {
  pending: ["", "Locked"],
  submitted: ["warn", "Proof in review"],
  approved: ["stamp", "Released"],
  rejected: ["high", "Sent back"],
};

export default function Scholarship() {
  const id = Number(useParams().id);
  const q = useQuery({ queryKey: ["scholarship", id], queryFn: () => api.scholarship(id), refetchInterval: 8000 });
  const feed = useQuery({ queryKey: ["feed", id], queryFn: () => api.feed({ scholarship: id, limit: 40 }), refetchInterval: 8000 });
  const { address } = useConnection();
  const tx = useWalletTx();

  // Stamp animation when a milestone changes state while the page is open.
  const prev = useRef<string | null>(null);
  const [landing, setLanding] = useState<number | null>(null);
  useEffect(() => {
    if (!q.data) return;
    const sig = q.data.milestones.map((m) => m.state).join();
    if (prev.current && prev.current !== sig) {
      const changed = q.data.milestones.findIndex((m, i) => prev.current!.split(",")[i] !== m.state);
      setLanding(changed);
    }
    prev.current = sig;
  }, [q.data]);

  if (q.isError) return <div className="wrap page"><p className="notice error">{(q.error as Error).message}</p></div>;
  const s = q.data;
  if (!s) return <div className="wrap page"><div className="skeleton" style={{ height: 420 }} /></div>;

  const m = money(s);
  const meta = s.metadata;
  const me = address?.toLowerCase();
  const isStudent = me === s.student;
  const myGift = s.donors.find((d) => d.donor === me);
  const claimable = m.unlocked - BigInt(s.withdrawn);

  return (
    <div className="wrap page">
      <Link to="/scholarships" className="small">All scholarships</Link>
      <header className="s-head">
        <div className="stack" style={{ ["--stack" as string]: "12px" }}>
          <div className="row" style={{ gap: 8 }}>
            {s.isDemo && <span className="chip">Demo student</span>}
            <span className="chip ok"><span className="dot" />Enrolment verified on-chain</span>
          </div>
          <h1 className="s-title">{meta?.title ?? `Scholarship #${s.id}`}</h1>
          <p className="muted">
            {meta?.studentName}, {meta?.program} at {meta?.institution}{meta?.location ? `. From ${meta.location}.` : "."}
          </p>
        </div>
      </header>

      <section className="s-jars sheet pad">
        <Jars s={s} height={240} landing={landing} />
        <dl className="money-row">
          <div><dt>Raised</dt><dd>{eth(m.raised)} <small>of {eth(m.goal)} ETH</small></dd></div>
          <div><dt>Released to student</dt><dd className="money-blue">{eth(m.unlocked)} ETH</dd></div>
          <div><dt>Held as completion bonus</dt><dd>{eth(m.bonusHeld)} ETH</dd></div>
          <div><dt>Still in escrow</dt><dd>{eth(m.escrowed - (m.unlocked - BigInt(s.withdrawn)))} ETH</dd></div>
        </dl>
      </section>

      <div className="s-grid">
        <div className="stack" style={{ ["--stack" as string]: "56px" }}>
          {meta?.story && (
            <section className="story">
              <h2>In {meta.studentName.split(" ")[0]}'s words</h2>
              <p>{meta.story}</p>
            </section>
          )}

          <section>
            <h2>Milestones</h2>
            <ol className="timeline">
              {s.milestones.map((ms) => {
                const [tone, label] = STATE[ms.state];
                const share = (m.goal * BigInt(ms.bps)) / 10000n;
                return (
                  <li key={ms.index} className={`tl ${ms.state} ${ms.index === s.currentMilestone && s.status === "active" ? "current" : ""}`}>
                    <div className="tl-head">
                      <h3>{ms.title}</h3>
                      <span className={`chip ${tone}`}>{label}</span>
                    </div>
                    <p className="small muted">{ms.description}</p>
                    <p className="tiny faint">
                      {pct(ms.bps)} of the goal ({eth(share)} ETH)
                      {ms.submittedAt && `. Proof sent ${dateShort(ms.submittedAt)}`}
                      {ms.decidedAt && ms.state === "approved" && `. Approved ${dateShort(ms.decidedAt)}`}
                    </p>
                    {ms.state === "rejected" && ms.rejectReason && <p className="notice error">Verifier: {ms.rejectReason}</p>}
                    {ms.review && (
                      <details className="review" open={ms.state === "submitted"}>
                        <summary>AI check of the proof</summary>
                        <RiskReport review={ms.review} />
                      </details>
                    )}
                    {ms.state === "submitted" && (
                      <p className="small"><Link to="/verify">Review this proof at the verifier desk</Link></p>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>

          <section>
            <h2 style={{ marginBottom: 18 }}>This scholarship's ledger</h2>
            <Ledger events={feed.data} showScholarship={false} />
            <p className="tiny faint" style={{ marginTop: 12 }}>
              Opened in <TxLink hash={s.createdTx} label="this transaction" />. Student wallet <AddressLink address={s.student} />.
            </p>
          </section>
        </div>

        <aside className="s-side">
          <DonatePanel s={s} />
          <ProofPanel s={s} />

          {isStudent && claimable > 0n && (
            <div className="sheet pad stack">
              <h3>{eth(claimable)} ETH is ready for you</h3>
              <button className="btn money block" disabled={tx.isPending} onClick={() => tx.mutate({ label: "Withdrawal", write: (c) => ({ address: c.fundMeUp, abi: fundMeUpAbi, functionName: "withdraw", args: [BigInt(s.id)] }) })}>
                Withdraw to my wallet
              </button>
            </div>
          )}
          {s.status === "cancelled" && myGift && !myGift.refunded && (
            <div className="sheet pad stack">
              <h3>Claim your refund</h3>
              <p className="small muted">You gave {eth(myGift.amount)} ETH. Your share of everything not released comes back to you.</p>
              <button className="btn block" disabled={tx.isPending} onClick={() => tx.mutate({ label: "Refund", write: (c) => ({ address: c.fundMeUp, abi: fundMeUpAbi, functionName: "refund", args: [BigInt(s.id)] }) })}>
                Claim refund
              </button>
            </div>
          )}

          <div className="donors">
            <h4>{s.donors.length ? `${s.donors.length} ${s.donors.length === 1 ? "donor" : "donors"}` : "No donors yet"}</h4>
            <ul>
              {s.donors.map((d) => (
                <li key={d.donor}>
                  <AddressLink address={d.donor}>{d.donor === me ? "You" : short(d.donor)}</AddressLink>
                  <span className="num">{eth(d.amount)} ETH{d.refunded ? " (refunded)" : ""}</span>
                </li>
              ))}
            </ul>
            <p className="tiny faint">Deadline {dateShort(s.deadline)}. If milestones aren't met by then, anyone can trigger refunds.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
