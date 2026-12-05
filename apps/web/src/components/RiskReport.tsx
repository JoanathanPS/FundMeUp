import type { ProofReviewDTO } from "@fundmeup/shared";
import { fileUrl } from "../lib/api";

const TONE = { approve: "ok", review: "warn", reject: "high" } as const;
const ICON = {
  pass: <path d="m4 8.5 2.6 2.5L12 5.5" />,
  fail: <path d="m5 5 6 6M11 5l-6 6" />,
  warn: <path d="M8 4.5v4.5M8 11.6v.1" />,
  skip: <path d="M5 8h6" />,
} as const;

/**
 * The automated check, shown as evidence: what was read off the document, then every rule
 * it was held against (passes included) with the values compared. A score alone reads as a
 * rubber stamp; the list shows what was actually verified and what still needs a human.
 */
export function RiskReport({ review }: { review: ProofReviewDTO }) {
  const x = review.extraction;
  const rows: [string, string | null][] = [
    ["Document", x.documentType.replace("_", " ")],
    ["Institution", calm(x.institution)],
    ["Name", x.studentName],
    ["Amount", x.amount !== null ? `${x.currency ?? ""} ${x.amount.toLocaleString("en-IN")}`.trim() : null],
    ["Date", x.date],
  ];
  const ran = review.checks.filter((c) => c.status !== "skip");
  const failed = ran.filter((c) => c.status === "fail").length;
  const warned = ran.filter((c) => c.status === "warn").length;
  const passed = ran.length - failed - warned;
  const summary = !ran.length
    ? `${review.flags.length} ${review.flags.length === 1 ? "rule" : "rules"} raised a problem`
    : failed
      ? `${failed} of ${ran.length} checks failed`
      : warned
        ? `${passed} of ${ran.length} checks passed, ${warned} to look at`
        : `All ${ran.length} checks passed`;
  return (
    <div className="stack" style={{ ["--stack" as string]: "16px" }}>
      <div className="row">
        <span className={`chip ${TONE[review.recommendation]}`}><span className="dot" /> Risk {review.riskScore}/100</span>
        <strong>{summary}</strong>
        <span className="spacer" />
        <a className="small" href={fileUrl(`ipfs://${review.cid}`)} target="_blank" rel="noreferrer">Open document</a>
      </div>

      <div>
        <h4 className="rr-h">Read from the document</h4>
        <dl className="extract">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd className={v ? "" : "faint"}>{v ?? "not found"}</dd>
            </div>
          ))}
        </dl>
      </div>

      {review.checks.length ? (
        <div>
          <h4 className="rr-h">Checked against the record</h4>
          <ul className="checks">
            {review.checks.map((c) => (
              <li key={c.code} className={c.status}>
                <svg viewBox="0 0 16 16" aria-label={c.status}>{ICON[c.status]}</svg>
                <div>
                  <strong>{c.label}</strong>
                  <span>{c.detail}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : review.flags.length ? (
        <ul className="flags">
          {review.flags.map((f) => (
            <li key={f.code} className={f.severity}><span className="w">+{f.weight}</span><span>{f.message}</span></li>
          ))}
        </ul>
      ) : null}

      <p className="tiny faint">
        Fields read by {review.extractor === "rules-v1" ? "the rule-based PDF parser" : review.extractor || "the extractor"}; file stored as{" "}
        {review.cid.slice(0, 14)}… (IPFS CID). These checks catch reused files and mismatched details. They can't prove a
        document is authentic, so the verifier still opens it before deciding.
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
