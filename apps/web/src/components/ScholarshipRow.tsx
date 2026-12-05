import { Link } from "react-router-dom";
import type { ScholarshipDTO } from "@fundmeup/shared";
import { eth, money } from "../lib/format";
import { SlimBar } from "./Milestones";

const STATUS: Record<string, [string, string]> = {
  active: ["money", "Open"],
  completed: ["stamp", "Completed"],
  cancelled: ["high", "Cancelled"],
};

export function ScholarshipRow({ s }: { s: ScholarshipDTO }) {
  const m = money(s);
  const meta = s.metadata;
  const [tone, label] = STATUS[s.status]!;
  const next = s.milestones[s.currentMilestone];
  return (
    <Link to={`/s/${s.id}`} className="srow">
      <div className="srow-main">
        <div className="row" style={{ gap: 8 }}>
          <span className={`chip ${tone}`}>{label}</span>
          {s.isDemo && <span className="chip">Demo student</span>}
        </div>
        <h3>{meta?.title ?? `Scholarship #${s.id}`}</h3>
        <p className="small muted">
          {meta?.studentName}, {meta?.program} at {meta?.institution}
        </p>
      </div>
      <div className="srow-money">
        <SlimBar s={s} />
        <div className="row small" style={{ justifyContent: "space-between", marginTop: 8 }}>
          <span><strong>{eth(m.raised)}</strong> <span className="faint">of {eth(m.goal)} ETH</span></span>
          <span className="faint">{s.donorCount} {s.donorCount === 1 ? "donor" : "donors"}</span>
        </div>
        {s.status === "active" && next && (
          <p className="tiny faint" style={{ marginTop: 4 }}>
            Next: {next.title} {next.state === "submitted" ? "(proof in review)" : ""}
          </p>
        )}
      </div>
    </Link>
  );
}
