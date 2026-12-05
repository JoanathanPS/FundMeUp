import type { ScholarshipDTO } from "@fundmeup/shared";
import { BPS, COMPLETION_BONUS_BPS } from "@fundmeup/shared";
import { eth, money, pct } from "../lib/format";

type S = Pick<ScholarshipDTO, "raised" | "goal" | "approvedBps" | "status" | "withdrawn" | "refunded" | "milestones">;
type Props = {
  s: S;
  /** Index of a milestone that was just decided, so its marker can confirm the change. */
  landing?: number | null;
  /** false = the track only (used in the create form preview). */
  labels?: boolean;
  fillOverride?: number;
};

const STATE_TEXT = { approved: "Released", submitted: "Proof in review", rejected: "Sent back, waiting for a new proof", pending: "Locked" } as const;

/**
 * A scholarship's milestones as a track plus a timeline.
 * Track: one segment per milestone, width = its share of the goal. Escrow is pro rata, so
 * every segment holds the same fraction of its share (the funded ratio); released ones are solid gold.
 */
export function Milestones({ s, landing = null, labels = true, fillOverride }: Props) {
  const m = money(s);
  const fill = Math.min(1, fillOverride ?? m.fundedRatio);
  return (
    <figure className="msx" aria-label={`${pct(s.approvedBps)} of milestones released, ${Math.round(fill * 100)}% funded`}>
      <div className="ms-track" aria-hidden>
        {s.milestones.map((ms) => (
          <span key={ms.index} className={`seg ${ms.state}`} style={{ flex: ms.bps }}>
            <i style={{ width: `${ms.state === "approved" ? 100 : fill * 100}%` }} />
          </span>
        ))}
      </div>
      {labels && (
        <ol className="ms-list">
          {s.milestones.map((ms) => {
            const held = (m.raised * BigInt(ms.bps)) / BigInt(BPS);
            const target = (m.goal * BigInt(ms.bps)) / BigInt(BPS);
            // an approved share pays out minus the completion bonus, which waits for the last milestone
            const bonus = ms.state === "approved" && s.status !== "completed" ? (held * BigInt(COMPLETION_BONUS_BPS)) / BigInt(BPS) : 0n;
            return (
              <li key={ms.index} className={`${ms.state} ${landing === ms.index ? "land" : ""}`}>
                <span className="ms-mark" aria-hidden>
                  {ms.state === "approved" && <svg viewBox="0 0 16 16"><path d="m4 8.5 2.6 2.5L12 5.5" /></svg>}
                  {ms.state === "rejected" && <svg viewBox="0 0 16 16"><path d="m5 5 6 6M11 5l-6 6" /></svg>}
                </span>
                <div className="ms-body">
                  <strong>{ms.title}</strong>
                  <span>{STATE_TEXT[ms.state as keyof typeof STATE_TEXT] ?? ms.state}</span>
                </div>
                <div className="ms-amt num">
                  <strong>{eth(held - bonus)} ETH</strong>
                  <span>{pct(ms.bps)} share{bonus > 0n ? ", 10% kept as bonus" : ms.state !== "approved" && held < target ? `, goal ${eth(target)}` : ""}</span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </figure>
  );
}

/** Flattened version for list rows. */
export function SlimBar({ s }: { s: S }) {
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
