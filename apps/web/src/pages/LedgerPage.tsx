import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { eth, short } from "../lib/format";
import { AddressLink } from "../lib/hooks";
import { Ledger } from "../components/Ledger";

export default function LedgerPage() {
  const feed = useQuery({ queryKey: ["feed", "all"], queryFn: () => api.feed({ limit: 100 }), refetchInterval: 5000 });
  const stats = useQuery({ queryKey: ["stats"], queryFn: api.stats, refetchInterval: 5000 });
  const board = useQuery({ queryKey: ["leaderboard"], queryFn: api.leaderboard });
  const s = stats.data;
  const lag = s ? s.headBlock - s.indexedBlock : 0;

  return (
    <div className="wrap page">
      <header className="page-head">
        <h1 className="page-title">Follow the money</h1>
        <p className="muted">Every entry is a contract event, read from the chain by FundMeUp's indexer and written into Postgres. Click any voucher to check it on the block explorer.</p>
      </header>

      {s && (
        <dl className="totals">
          <div><dt>Donated</dt><dd>{eth(s.totalRaised)} ETH</dd></div>
          <div><dt>Released to students</dt><dd>{eth(s.totalReleased)} ETH</dd></div>
          <div><dt>Refunded to donors</dt><dd>{eth(s.totalRefunded)} ETH</dd></div>
          <div><dt>Held in escrow</dt><dd>{eth(s.escrowed)} ETH</dd></div>
          <div><dt>Verified students</dt><dd>{s.studentsVerified}</dd></div>
        </dl>
      )}

      <div className="ledger-grid">
        <section>
          <Ledger events={feed.data} />
        </section>
        <aside className="stack" style={{ ["--stack" as string]: "28px" }}>
          <div>
            <h3>Donors</h3>
            <ol className="board">
              {board.data?.map((d) => (
                <li key={d.donor}>
                  <AddressLink address={d.donor}>{short(d.donor)}</AddressLink>
                  <span className="faint small">{d.scholarships} {d.scholarships === 1 ? "student" : "students"}</span>
                  <strong className="num">{eth(d.total)} ETH</strong>
                </li>
              ))}
            </ol>
          </div>
          {s && (
            <div className="small muted">
              <h3 style={{ marginBottom: 6 }}>Indexer</h3>
              <p>
                Synced to block {s.indexedBlock.toLocaleString()}{lag > 0 ? `, ${lag} behind the chain head` : ", up to date with the chain head"}.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
