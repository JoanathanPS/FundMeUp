import { useEffect, useState } from "react";
import { useConnection } from "wagmi";
import { fundMeUpAbi, type ProofReviewDTO, type ScholarshipDTO } from "@fundmeup/shared";
import { api } from "../lib/api";
import { useDemoAction, useMe, useWalletTx, errorText } from "../lib/hooks";
import { useToast } from "../lib/toast";
import { RiskReport } from "./RiskReport";
import { WalletButton } from "./WalletButton";

type Sample = { file: string; label: string; hint: string };

/**
 * Submit proof for the current milestone. Demo scholarships: pick a sample document and
 * the server submits as the demo student. Real scholarships: the student uploads their
 * own file, the API reviews it, and their wallet sends submitProof(uri).
 */
export function ProofPanel({ s }: { s: ScholarshipDTO }) {
  const idx = s.currentMilestone;
  const ms = s.milestones[idx];
  const { address } = useConnection();
  const { signedIn } = useMe();
  const isStudent = address?.toLowerCase() === s.student;
  const [samples, setSamples] = useState<Sample[]>([]);
  const [pick, setPick] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [review, setReview] = useState<ProofReviewDTO | null>(null);
  const toast = useToast();
  const tx = useWalletTx();
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    fetch("/samples/index.json").then((r) => r.json()).then((list: Sample[]) => {
      setSamples(list);
      const inst = s.metadata?.institution.toLowerCase() ?? "";
      const match = list.find((x) => inst.split(" ").some((w) => w.length > 3 && x.label.toLowerCase().includes(w)));
      setPick((match ?? list[0])!.file);
    });
  }, [s.id]);

  const demo = useDemoAction(async (sample: string) => {
    const blob = await (await fetch(`/samples/${sample}`)).blob();
    const form = new FormData();
    form.append("scholarshipId", String(s.id));
    form.append("file", new File([blob], sample, { type: "application/pdf" }));
    const r = await api.demoProof(form);
    setReview(r.review);
    return r;
  }, "Proof submitted");

  if (!ms || s.status !== "active" || (ms.state !== "pending" && ms.state !== "rejected")) return null;
  const firstName = s.metadata?.studentName.split(" ")[0] ?? "the student";

  if (s.isDemo) {
    return (
      <div className="sheet pad stack" style={{ ["--stack" as string]: "14px" }}>
        <h3>Submit proof as {firstName}</h3>
        <p className="small muted">
          Milestone {idx + 1}: {ms.title}. Choose a document. The AI check reads it, then {firstName}'s demo wallet puts the file's IPFS address on-chain.
        </p>
        <div className="samples" role="radiogroup" aria-label="Sample document">
          {samples.map((x) => (
            <label key={x.file} className={pick === x.file ? "on" : ""}>
              <input type="radio" name="sample" checked={pick === x.file} onChange={() => setPick(x.file)} />
              <span>
                <strong>{x.label}</strong>
                <span className="tiny faint">{x.hint}</span>
              </span>
              <a className="tiny" href={`/samples/${x.file}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>View</a>
            </label>
          ))}
        </div>
        <button className="btn block" disabled={!pick || demo.isPending} onClick={() => demo.mutate(pick)}>
          {demo.isPending ? <><span className="spinner" /> Reading the document…</> : "Run the AI check and submit"}
        </button>
        {review && <div className="sheet pad"><RiskReport review={review} /></div>}
      </div>
    );
  }

  if (!isStudent) return null;

  const upload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("scholarshipId", String(s.id));
      form.append("file", file);
      const r = await api.proof(form);
      setReview(r);
      tx.mutate({
        label: "Proof submitted",
        write: (cfg) => ({ address: cfg.fundMeUp, abi: fundMeUpAbi, functionName: "submitProof", args: [BigInt(s.id), r.uri] }),
      });
    } catch (e) {
      toast({ title: "Upload failed", body: errorText(e), tone: "error" });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="sheet pad stack" style={{ ["--stack" as string]: "14px" }}>
      <h3>Submit proof for {ms.title}</h3>
      {ms.state === "rejected" && <p className="notice error">Sent back: {ms.rejectReason}. Upload a clearer or correct document.</p>}
      {!signedIn ? (
        <WalletButton requireSignIn />
      ) : (
        <>
          <input className="input" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <button className="btn block" disabled={!file || uploading || tx.isPending} onClick={upload}>
            {uploading || tx.isPending ? <><span className="spinner" /> Working…</> : "Check document and submit"}
          </button>
        </>
      )}
      {review && <div className="sheet pad"><RiskReport review={review} /></div>}
    </div>
  );
}
