import PdfPage from "../components/PdfPage";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { fundMeUpAbi, studentIdentityAbi, type ScholarshipDTO } from "@fundmeup/shared";
import { api, fileUrl, type Application } from "../lib/api";
import { useDemoAction, useMe, useWalletTx } from "../lib/hooks";
import { RiskReport } from "../components/RiskReport";
import { WalletButton } from "../components/WalletButton";
import { short } from "../lib/format";

export default function VerifierDesk() {
  const q = useQuery({ queryKey: ["queue"], queryFn: api.queue, refetchInterval: 8000 });
  const { data: me, signedIn } = useMe();
  const isVerifier = signedIn && !!me?.isVerifier;

  return (
    <div className="wrap page">
      <header className="page-head">
        <h1 className="page-title">Verify proofs and enrolments</h1>
        <p className="muted">
          Proofs waiting for a decision, with what the AI check found. Approving releases that milestone's share from escrow; sending it back lets the student try again.
          Demo proofs can be decided by anyone. Real ones need a wallet with the verifier role.
        </p>
        <div className="row"><WalletButton requireSignIn /> {isVerifier && <span className="chip stamp">You hold the verifier role</span>}</div>
      </header>

      <section className="stack" style={{ ["--stack" as string]: "20px" }}>
        <h2>Milestone proofs</h2>
        {q.data?.milestones.length === 0 && (
          <p className="notice">Nothing waiting. Submit a proof as a demo student from any <Link to="/scholarships">open scholarship</Link>, and it lands here.</p>
        )}
        {q.data?.milestones.map((s) => <ProofCase key={s.id} s={s} isVerifier={isVerifier} />)}
        {!q.data && <div className="skeleton" style={{ height: 380 }} />}
      </section>

      <section className="stack" style={{ ["--stack" as string]: "20px", marginTop: 64 }}>
        <h2>Enrolment applications</h2>
        <p className="muted small">Students upload proof of enrolment. Approving mints their soulbound credential, which lets them open a scholarship.</p>
        {q.data?.applications.length === 0 && <p className="faint small">No applications waiting.</p>}
        {q.data?.applications.map((a) => <ApplicationCase key={a.id} a={a} isVerifier={isVerifier} />)}
      </section>
    </div>
  );
}

function DocPreview({ uri, mime }: { uri: string; mime: string }) {
  const src = fileUrl(uri);
  return (
    <div className="doc">
      {mime.startsWith("image/") ? <img src={src} alt="Submitted document" /> : <PdfPage src={src} title="Submitted document, page 1" />}
    </div>
  );
}

function ProofCase({ s, isVerifier }: { s: ScholarshipDTO; isVerifier: boolean }) {
  const ms = s.milestones[s.currentMilestone]!;
  const [reason, setReason] = useState("");
  const [decided, setDecided] = useState<"approve" | "reject" | null>(null);
  const demo = useDemoAction(
    (d: "approve" | "reject") => api.demoDecide(s.id, d, d === "reject" ? reason || undefined : undefined).then((r) => (setDecided(d), r)),
    "Decision recorded",
  );
  const tx = useWalletTx();
  const canAct = s.isDemo || isVerifier;
  const busy = demo.isPending || tx.isPending;

  const decide = (d: "approve" | "reject") => {
    if (s.isDemo) return demo.mutate(d);
    tx.mutate(
      {
        label: d === "approve" ? "Milestone approved" : "Proof sent back",
        write: (cfg) =>
          d === "approve"
            ? { address: cfg.fundMeUp, abi: fundMeUpAbi, functionName: "approveMilestone", args: [BigInt(s.id), ms.review?.riskScore ?? 0] }
            : { address: cfg.fundMeUp, abi: fundMeUpAbi, functionName: "rejectMilestone", args: [BigInt(s.id), reason || "Proof did not meet requirements"] },
      },
      { onSuccess: () => setDecided(d) },
    );
  };

  return (
    <article className="case sheet">
      <div className="case-doc">
        {ms.proofUri && <DocPreview uri={ms.proofUri} mime={ms.review?.mime ?? "application/pdf"} />}
        {decided && (
          <div className={`stamp-mark land ${decided === "reject" ? "reject" : ""}`} style={{ fontSize: "1.5rem", top: "40%" }}>
            {decided === "approve" ? "Approved" : "Sent back"}
          </div>
        )}
      </div>
      <div className="case-body stack" style={{ ["--stack" as string]: "16px" }}>
        <div>
          <div className="row" style={{ gap: 8 }}>
            {s.isDemo && <span className="chip">Demo</span>}
            <span className="faint small">Scholarship #{s.id}, milestone {ms.index + 1} of {s.milestones.length}</span>
          </div>
          <h3 style={{ marginTop: 8 }}><Link to={`/s/${s.id}`}>{s.metadata?.studentName}</Link>: {ms.title}</h3>
          <p className="small muted">{s.metadata?.institution}</p>
        </div>
        {ms.review ? <RiskReport review={ms.review} /> : <p className="notice">No AI review on file for this proof (submitted outside the app).</p>}
        {canAct ? (
          <div className="stack" style={{ ["--stack" as string]: "10px" }}>
            <input className="input" placeholder="Reason, if sending back (shown to the student)" value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="row">
              <button className="btn stamp" disabled={busy || !!decided} onClick={() => decide("approve")}>
                {busy ? <span className="spinner" /> : null} Approve and release
              </button>
              <button className="btn danger" disabled={busy || !!decided} onClick={() => decide("reject")}>Send back</button>
            </div>
          </div>
        ) : (
          <p className="small faint">Sign in with a verifier wallet to decide on this proof.</p>
        )}
      </div>
    </article>
  );
}

function ApplicationCase({ a, isVerifier }: { a: Application; isVerifier: boolean }) {
  const tx = useWalletTx();
  return (
    <article className="case sheet">
      <div className="case-doc"><DocPreview uri={`ipfs://${a.doc_cid}`} mime={a.mime} /></div>
      <div className="case-body stack" style={{ ["--stack" as string]: "16px" }}>
        <div>
          <h3>{a.review.studentName}</h3>
          <p className="small muted">{a.program}, {a.institution}. Wallet {short(a.address)}</p>
        </div>
        <RiskReport review={{ ...a.review, checks: a.review.checks ?? [], cid: a.doc_cid, scholarshipId: 0, milestone: 0, extractor: "", mime: a.mime, createdAt: a.created_at, recommendation: a.review.recommendation as "approve" }} />
        {isVerifier ? (
          <div className="row">
            <button className="btn stamp" disabled={tx.isPending} onClick={() => tx.mutate({ label: "Credential minted", write: (c) => ({ address: c.identity, abi: studentIdentityAbi, functionName: "verify", args: [a.address, a.institution, a.program, a.ai_score] }) })}>
              Mint credential
            </button>
            <button className="btn danger" onClick={() => api.rejectApplication(a.id)}>Decline</button>
          </div>
        ) : (
          <p className="small faint">Only a verifier wallet can mint credentials.</p>
        )}
      </div>
    </article>
  );
}
