import type { ProofReviewDTO } from "@fundmeup/shared";
import { fileUrl } from "../lib/api";

const TONE = { approve: "ok", review: "warn", reject: "high" } as const;
const VERDICT = { approve: "Looks genuine", review: "Needs a closer look", reject: "Likely not valid" } as const;

/** What the AI pipeline read from the document, and every rule that fired. */
export function RiskReport({ review, compact = false }: { review: ProofReviewDTO; compact?: boolean }) {
  const x = review.extraction;
  const rows: [string, string | null][] = [
    ["Document", x.documentType.replace("_", " ")],
    ["Institution", calm(x.institution)],
    ["Name", x.studentName],
    ["Amount", x.amount !== null ? `${x.currency ?? ""} ${x.amount.toLocaleString("en-IN")}`.trim() : null],
    ["Date", x.date],
  ];
  return (
    <div className="stack" style={{ ["--stack" as string]: "14px" }}>
      <div className="row">
        <span className={`chip ${TONE[review.recommendation]}`}>
          <span className="dot" /> Risk {review.riskScore}/100
        </span>
        <strong>{VERDICT[review.recommendation]}</strong>
        <span className="spacer" />
        <a className="small" href={fileUrl(`ipfs://${review.cid}`)} target="_blank" rel="noreferrer">Open document</a>
      </div>
      {!compact && (
        <dl className="extract">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd className={v ? "" : "faint"}>{v ?? "not found"}</dd>
            </div>
          ))}
        </dl>
      )}
      {review.flags.length ? (
        <ul className="flags">
          {review.flags.map((f) => (
            <li key={f.code} className={f.severity}>
              <span className="w">+{f.weight}</span>
              <span>{f.message}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="small muted">No rules fired: the institution, name, date and document type all check out.</p>
      )}
      <p className="tiny faint">
        Read by {review.extractor === "rules-v1" ? "the rule-based extractor" : review.extractor}. File stored as {review.cid.slice(0, 14)}… (IPFS CID).
      </p>
    </div>
  );
}

/** Receipts shout ("NATIONAL INSTITUTE OF ..."); show it in title case. */
function calm(v: string | null | undefined) {
  if (!v || v !== v.toUpperCase() || !/[A-Z]{4}/.test(v)) return v ?? null;
  const small = new Set(["of", "and", "for", "the", "in", "at"]);
  return v.toLowerCase().split(/\s+/).map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
}
