import type { ScholarshipDTO } from "@fundmeup/shared";
import { COMPLETION_BONUS_BPS, BPS } from "@fundmeup/shared";
import { eth, money, pct } from "../lib/format";

type Props = {
  s: Pick<ScholarshipDTO, "raised" | "goal" | "approvedBps" | "status" | "withdrawn" | "refunded" | "milestones">;
  height?: number;
  /** Index of a milestone whose stamp should animate in (after a user action). */
  landing?: number | null;
  labels?: boolean;
  fillOverride?: number;
};

/**
 * One jar per milestone. Width = the milestone's share of the goal, fill = how much of
 * the goal has been raised (escrow is pro rata, so every jar fills to the same level).
 * Approved jars turn solid ink-blue: that share is released to the student, with the
 * striped top being the 10% completion bonus held back until the end.
 */
export function Jars({ s, height = 180, landing = null, labels = true, fillOverride }: Props) {
  const m = money(s);
  const fill = Math.min(1, fillOverride ?? m.fundedRatio);
  const bonusPct = s.status === "completed" ? 0 : (COMPLETION_BONUS_BPS / BPS) * 100;
  return (
    <figure style={{ margin: 0 }} aria-label={`${pct(s.approvedBps)} of milestones approved, ${Math.round(fill * 100)}% funded`}>
      <div className="jars" style={{ ["--jar-h" as string]: `${height}px` }}>
        {s.milestones.map((ms) => {
          const share = (m.raised * BigInt(ms.bps)) / BigInt(BPS);
          const cls = ms.state === "approved" ? "released" : ms.state === "submitted" ? "submitted" : "";
          return (
            <div key={ms.index} className={`jar ${cls}`} style={{ flex: ms.bps, ["--bonus" as string]: `${bonusPct}%` }}>
              <div className="cap">
                <span>{pct(ms.bps)}</span>
                {ms.state === "submitted" && <span title="Proof waiting for review">in review</span>}
              </div>
              <div className="fill" style={{ height: `${fill * 100}%` }} />
              {ms.state === "approved" && (
                <div className={`stamp-mark ${landing === ms.index ? "land" : ""}`} aria-hidden>
                  Released
                  <small>{eth(share)} ETH</small>
                </div>
              )}
              {ms.state === "rejected" && (
                <div className={`stamp-mark reject ${landing === ms.index ? "land" : ""}`} aria-hidden>
                  Sent back
                </div>
              )}
            </div>
          );
        })}
      </div>
      {labels && (
        <div className="jar-labels">
          {s.milestones.map((ms) => (
            <div key={ms.index} style={{ flex: ms.bps }}>
              <strong title={ms.title}>{ms.title}</strong>
              <span className="faint">
                {ms.state === "approved" ? "released" : ms.state === "submitted" ? "proof in review" : ms.state === "rejected" ? "resubmit proof" : "locked"}
              </span>
            </div>
          ))}
        </div>
      )}
    </figure>
  );
}

/** Flattened version for list rows. */
export function SlimBar({ s }: { s: Props["s"] }) {
  const m = money(s);
  const goal = Number(m.goal) || 1;
  const rel = (Number(m.raised) * (s.approvedBps / BPS)) / goal;
  const esc = Number(m.raised) / goal - rel;
  let acc = 0;
  return (
    <div className="bar" role="img" aria-label={`${Math.round(m.fundedRatio * 100)}% funded`}>
      <span className="rel" style={{ width: `${rel * 100}%` }} />
      <span className="esc" style={{ width: `${esc * 100}%` }} />
      {s.milestones.slice(0, -1).map((ms) => {
        acc += ms.bps;
        return <i key={ms.index} className="tick" style={{ left: `${(acc / BPS) * 100}%` }} />;
      })}
    </div>
  );
}
