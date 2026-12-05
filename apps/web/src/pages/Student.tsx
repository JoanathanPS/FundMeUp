import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { parseEther, decodeEventLog } from "viem";
import { usePublicClient, useWalletClient } from "wagmi";
import { fundMeUpAbi, type ScholarshipDTO } from "@fundmeup/shared";
import { api } from "../lib/api";
import { errorText, useChainName, useMe, useRefreshAll } from "../lib/hooks";
import { useToast } from "../lib/toast";
import { Milestones } from "../components/Milestones";
import { ScholarshipRow } from "../components/ScholarshipRow";
import { WalletButton } from "../components/WalletButton";

export default function Student() {
  const chainName = useChainName();
  const { data: me, signedIn, address } = useMe();
  const demos = useQuery({ queryKey: ["scholarships", "active"], queryFn: () => api.scholarships({ status: "active" }) });
  const mine = useQuery({
    queryKey: ["scholarships", "mine", address],
    queryFn: () => api.scholarships({ student: address!.toLowerCase() }),
    enabled: !!address && signedIn,
  });
  const needsProof = demos.data?.filter((s) => s.isDemo && ["pending", "rejected"].includes(s.milestones[s.currentMilestone]?.state ?? ""));

  return (
    <div className="wrap page">
      <header className="page-head">
        <h1 className="page-title">Get your fees funded, one milestone at a time</h1>
        <p className="muted">
          Get your enrolment verified once, open a scholarship with the milestones that matter to you, and prove each one with a receipt or marksheet.
        </p>
      </header>

      <div className="student-grid">
        <section className="stack" style={{ ["--stack" as string]: "16px" }}>
          <h2>Try it as a demo student</h2>
          <p className="muted small">These students are fictional, but their scholarships are real contracts. Open one and submit a sample receipt; the AI check runs on it and the proof goes on-chain.</p>
          <div className="srows compact">
            {needsProof?.map((s) => <ScholarshipRow key={s.id} s={s} />)}
            {needsProof && !needsProof.length && <p className="faint small" style={{ paddingTop: 16 }}>Every demo student has a proof in review. Decide on one under <Link to="/verify">Receipts, please</Link>.</p>}
          </div>
        </section>

        <section className="stack" style={{ ["--stack" as string]: "20px" }}>
          <h2>With your own wallet</h2>
          <ol className="flow">
            <li className={me?.isStudent ? "done" : ""}>
              <h3>Get verified</h3>
              {!address ? (
                <><p className="small muted">Connect a wallet on {chainName} to start.</p><WalletButton /></>
              ) : !signedIn ? (
                <><p className="small muted">Sign a message to prove the wallet is yours. No gas.</p><WalletButton requireSignIn /></>
              ) : me?.isStudent ? (
                <p className="small">Verified at {me.credential?.institution}. Your credential is a soulbound token in your wallet.</p>
              ) : me?.application?.status === "pending" ? (
                <p className="small">Application sent. AI score {me.application.ai_score}/100; a verifier will mint your credential.</p>
              ) : (
                <ApplyForm />
              )}
            </li>
            <li className={mine.data?.length ? "done" : ""}>
              <h3>Open a scholarship</h3>
              {me?.isStudent ? <CreateForm /> : <p className="small faint">Available once you're verified.</p>}
            </li>
            <li>
              <h3>Prove each milestone</h3>
              <p className="small faint">Upload proof from your scholarship's page. Approved milestones release money you can withdraw.</p>
            </li>
          </ol>
          {!!mine.data?.length && (
            <div className="srows compact">
              {mine.data.map((s: ScholarshipDTO) => <ScholarshipRow key={s.id} s={s} />)}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ApplyForm() {
  const toast = useToast();
  const refresh = useRefreshAll();
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.apply(new FormData(e.currentTarget));
      toast({ title: "Application sent", body: `AI score ${(r.review as { aiScore: number }).aiScore}/100. A verifier will review it.` });
      refresh();
    } catch (err) {
      toast({ title: "Couldn't send application", body: errorText(err), tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="stack" style={{ ["--stack" as string]: "12px" }} onSubmit={submit}>
      <div className="field"><label htmlFor="sn">Your name, as on the document</label><input id="sn" name="studentName" className="input" required /></div>
      <div className="field"><label htmlFor="in">Institution</label><input id="in" name="institution" className="input" required /></div>
      <div className="field"><label htmlFor="pr">Programme</label><input id="pr" name="program" className="input" required /></div>
      <div className="field">
        <label htmlFor="fl">Proof of enrolment</label>
        <input id="fl" name="file" type="file" className="input" accept="application/pdf,image/png,image/jpeg" required />
        <span className="hint">A bonafide certificate, ID card or fee receipt. PDF or image, under 4 MB.</span>
      </div>
      <button className="btn" disabled={busy}>{busy ? <><span className="spinner" /> Checking…</> : "Send for verification"}</button>
    </form>
  );
}

type Ms = { title: string; description: string; weight: number };

function CreateForm() {
  const { data: me } = useMe();
  const { data: wallet } = useWalletClient();
  const pub = usePublicClient();
  const toast = useToast();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ title: "", story: "", studentName: "", program: "", location: "", goal: "0.01", days: "180" });
  const [ms, setMs] = useState<Ms[]>([
    { title: "Semester 1 fees", description: "", weight: 50 },
    { title: "Semester 2 fees", description: "", weight: 50 },
  ]);
  const total = ms.reduce((a, m) => a + m.weight, 0);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const preview = {
    raised: "0", goal: "1", approvedBps: 0, status: "active" as const, withdrawn: "0", refunded: "0",
    milestones: ms.map((m, i) => ({ index: i, bps: Math.max(1, m.weight * 100), state: "pending" as const, title: m.title || `Milestone ${i + 1}`, description: "", riskScore: null, proofUri: null, submittedAt: null, decidedAt: null, rejectReason: null, review: null })),
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet || !pub) return;
    if (total !== 100) return toast({ title: "Milestone shares must add up to 100%", tone: "error" });
    setBusy(true);
    try {
      const cfg = await api.config();
      const { uri } = await api.metadata({
        title: f.title, story: f.story, studentName: f.studentName, program: f.program,
        institution: me?.credential?.institution ?? "", location: f.location || undefined,
        milestones: ms.map(({ title, description }) => ({ title, description })),
      });
      const deadline = Math.floor(Date.now() / 1000) + Number(f.days) * 86400;
      const args = [parseEther(f.goal), deadline, ms.map((m) => m.weight * 100), uri] as const;
      const { request } = await pub.simulateContract({ address: cfg.fundMeUp, abi: fundMeUpAbi, functionName: "createScholarship", args, account: wallet.account });
      const hash = await wallet.writeContract(request);
      const receipt = await pub.waitForTransactionReceipt({ hash });
      const log = receipt.logs.map((l) => { try { return decodeEventLog({ abi: fundMeUpAbi, ...l }); } catch { return null; } }).find((x) => x?.eventName === "ScholarshipCreated");
      const id = log && "id" in log.args ? Number(log.args.id) : null;
      toast({ title: "Scholarship opened" });
      setTimeout(() => nav(id ? `/s/${id}` : "/scholarships"), 1200);
    } catch (err) {
      toast({ title: "Couldn't open the scholarship", body: errorText(err), tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack" style={{ ["--stack" as string]: "12px" }} onSubmit={submit}>
      <div className="field"><label htmlFor="t">Title</label><input id="t" className="input" value={f.title} onChange={set("title")} placeholder="First in my family to study engineering" required minLength={4} /></div>
      <div className="field"><label htmlFor="st">Your story</label><textarea id="st" className="textarea" value={f.story} onChange={set("story")} required minLength={20} placeholder="Who you are, what you're studying, and what this money changes." /></div>
      <div className="two">
        <div className="field"><label htmlFor="n">Name</label><input id="n" className="input" value={f.studentName} onChange={set("studentName")} required /></div>
        <div className="field"><label htmlFor="p">Programme</label><input id="p" className="input" value={f.program} onChange={set("program")} required /></div>
      </div>
      <div className="two">
        <div className="field"><label htmlFor="g">Goal (ETH)</label><input id="g" className="input" inputMode="decimal" value={f.goal} onChange={set("goal")} required /></div>
        <div className="field"><label htmlFor="d">Deadline (days)</label><input id="d" className="input" inputMode="numeric" value={f.days} onChange={set("days")} required /></div>
      </div>
      <fieldset className="ms-editor">
        <legend>Milestones <span className={total === 100 ? "faint" : "bad"}>{total}% of 100%</span></legend>
        <Milestones s={preview} labels={false} />
        {ms.map((m, i) => (
          <div key={i} className="ms-line">
            <input className="input" aria-label={`Milestone ${i + 1} title`} value={m.title} onChange={(e) => setMs(ms.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} required />
            <input className="input pct-in" aria-label={`Milestone ${i + 1} share`} inputMode="numeric" value={m.weight} onChange={(e) => setMs(ms.map((x, j) => (j === i ? { ...x, weight: Math.min(100, Number(e.target.value.replace(/\D/g, "")) || 0) } : x)))} />
            <button type="button" className="btn ghost small" aria-label="Remove milestone" disabled={ms.length === 1} onClick={() => setMs(ms.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        <button type="button" className="btn ghost small" disabled={ms.length >= 12} onClick={() => setMs([...ms, { title: "", description: "", weight: 0 }])}>Add milestone</button>
      </fieldset>
      <button className="btn money" disabled={busy}>{busy ? <><span className="spinner" /> Opening…</> : "Open scholarship"}</button>
    </form>
  );
}
