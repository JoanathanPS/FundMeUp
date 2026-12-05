import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import type { FeedEventDTO } from "@fundmeup/shared";
import { ago, eth, EVENT_COPY, short } from "../lib/format";
import { TxLink } from "../lib/hooks";

const IN = new Set(["Funded"]);
const OUT = new Set(["Withdrawn", "Refunded"]);

/** The chain, written up like an account book: date, particulars, amount, voucher (tx). */
export function Ledger({ events, showScholarship = true, empty = "Nothing recorded yet." }: { events: FeedEventDTO[] | undefined; showScholarship?: boolean; empty?: string }) {
  const seen = useRef<Set<string> | null>(null);
  const first = seen.current === null;
  const fresh = new Set(first ? [] : (events ?? []).filter((e) => !seen.current!.has(e.id)).map((e) => e.id));
  useEffect(() => {
    if (events) seen.current = new Set(events.map((e) => e.id));
  }, [events]);

  if (!events) return <div className="skeleton" style={{ height: 220 }} />;
  if (!events.length) return <p className="muted">{empty}</p>;
  return (
    <table className="ledger">
      <thead>
        <tr>
          <th>When</th>
          <th>Particulars</th>
          <th style={{ textAlign: "right" }}>Amount</th>
          <th>Tx</th>
        </tr>
      </thead>
      <tbody>
        {events.map((e) => (
          <tr key={e.id} className={fresh.has(e.id) ? "fresh" : ""}>
            <td className="when tiny" title={new Date(e.blockTime).toLocaleString()}>{ago(e.blockTime)}</td>
            <td>
              {(EVENT_COPY[e.name] ?? (() => e.name))(e.data)}
              {showScholarship && e.scholarshipId !== null && (
                <>
                  {" "}
                  <Link className="small" to={`/s/${e.scholarshipId}`}>#{e.scholarshipId}</Link>
                </>
              )}
              {e.actor && e.name === "Funded" && <span className="faint small"> from {short(e.actor)}</span>}
            </td>
            <td className={`amt ${IN.has(e.name) ? "in" : OUT.has(e.name) ? "out" : ""}`}>
              {e.amount && (IN.has(e.name) || OUT.has(e.name)) ? `${IN.has(e.name) ? "+" : "−"}${eth(e.amount)} ETH` : ""}
            </td>
            <td className="tx tiny"><TxLink hash={e.txHash} label={`${e.txHash.slice(0, 8)}…`} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
