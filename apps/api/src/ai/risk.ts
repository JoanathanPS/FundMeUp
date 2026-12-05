import type { ProofExtraction, RiskCheck, RiskFlag } from "@fundmeup/shared";

export type RiskContext = {
  expectedInstitution: string | null;
  expectedStudentName: string | null;
  /** Milestone title, e.g. "Semester 1 fees". Used to check document type fits. */
  milestoneTitle: string;
  scholarshipCreatedAt: Date;
  now: Date;
  /** Other (scholarship, milestone) pairs this exact file was already submitted for. */
  duplicateOf: { scholarshipId: number; milestone: number }[];
};

const STOP = new Set(["of", "the", "and", "for", "&", "-", "at", "in"]);
const tokens = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w && !STOP.has(w));
const acronym = (s: string) => tokens(s).map((w) => w[0]).join("");

/**
 * Institution names are written many ways ("IIT Madras", "Indian Institute of Technology,
 * Madras"). Match on token overlap, and also compare acronyms of the long form.
 */
export function institutionsMatch(a: string, b: string): boolean {
  const ta = new Set(tokens(a));
  const tb = new Set(tokens(b));
  if (!ta.size || !tb.size) return false;
  const inter = [...ta].filter((w) => tb.has(w)).length;
  const overlap = inter / Math.min(ta.size, tb.size);
  if (overlap >= 0.6) return true;
  const expand = (short: Set<string>, long: string) => {
    const acr = acronym(long);
    return [...short].some((w) => w.length >= 2 && w.length <= 6 && acr.startsWith(w)) &&
      [...short].filter((w) => w.length > 6 || !acr.startsWith(w)).every((w) => tokens(long).includes(w));
  };
  return expand(ta, b) || expand(tb, a);
}

export function namesMatch(a: string, b: string): boolean {
  const ta = tokens(a);
  const tb = new Set(tokens(b));
  return ta.filter((w) => tb.has(w)).length >= Math.min(2, ta.length, tb.size);
}

const EXPECTED_TYPE: [RegExp, ProofExtraction["documentType"][]][] = [
  [/fee|tuition|hostel|admission/i, ["fee_receipt", "invoice"]],
  [/semester|exam|result|grade|marks|year/i, ["marksheet", "fee_receipt"]],
  [/enrol|admission|bonafide/i, ["enrollment_letter", "fee_receipt"]],
  [/book|laptop|equipment|supplies/i, ["invoice", "fee_receipt"]],
];

const pretty = (t: string) => t.replace(/_/g, " ");

/**
 * Explainable risk score. Every rule runs and is reported as a check (pass, fail, warn or
 * skip, with the values it compared), so the verifier sees what was verified, not only
 * what went wrong. Failing rules add weight: 0 = nothing suspicious, 100 = almost
 * certainly not valid proof. Deterministic, so it is unit-testable and the same
 * document always scores the same.
 */
export function scoreRisk(x: ProofExtraction, ctx: RiskContext) {
  const flags: RiskFlag[] = [];
  const checks: RiskCheck[] = [];
  const check = (code: string, label: string, status: RiskCheck["status"], detail: string) =>
    checks.push({ code, label, status, detail });
  const add = (code: string, severity: RiskFlag["severity"], weight: number, message: string) =>
    flags.push({ code, severity, weight, message });

  // 1. reuse: the CID is a hash of the bytes, so an identical file always has the same one
  if (ctx.duplicateOf.length) {
    const d = ctx.duplicateOf[0]!;
    const msg = `This exact file was already submitted for scholarship #${d.scholarshipId}, milestone ${d.milestone + 1}.`;
    add("DUPLICATE_DOCUMENT", "high", 60, msg);
    check("DUPLICATE_DOCUMENT", "File not used before", "fail", msg);
  } else {
    check("DUPLICATE_DOCUMENT", "File not used before", "pass", "Its content hash (IPFS CID) matches no other proof on any scholarship.");
  }

  // 2. legibility
  const conf = `${Math.round(x.confidence * 100)}% of the expected fields were read.`;
  if (x.confidence < 0.35) {
    add("LOW_CONFIDENCE", "warn", 25, "Document is hard to read or incomplete.");
    check("LOW_CONFIDENCE", "Readable", "fail", `${conf} Hard to read or incomplete.`);
  } else if (x.confidence < 0.6) {
    add("PARTIAL_READ", "info", 10, "Some fields could not be read.");
    check("PARTIAL_READ", "Readable", "warn", `${conf} Some fields are missing.`);
  } else check("READABLE", "Readable", "pass", conf);

  // 3. document type against what the milestone asks for
  const expected = EXPECTED_TYPE.find(([re]) => re.test(ctx.milestoneTitle))?.[1];
  if (x.documentType === "other") {
    add("NOT_EDUCATION_DOC", "high", 30, "Doesn't look like a receipt, marksheet or enrolment letter.");
    check("NOT_EDUCATION_DOC", "Right kind of document", "fail", "Not a fee receipt, marksheet, invoice or enrolment letter.");
  } else if (expected && !expected.includes(x.documentType)) {
    const msg = `A ${pretty(x.documentType)} doesn't usually prove "${ctx.milestoneTitle}".`;
    add("TYPE_MISMATCH", "warn", 15, msg);
    check("TYPE_MISMATCH", "Right kind of document", "warn", `${msg} Expected: ${expected.map(pretty).join(" or ")}.`);
  } else {
    check("DOCUMENT_TYPE", "Right kind of document", "pass",
      expected ? `A ${pretty(x.documentType)}, which fits "${ctx.milestoneTitle}".` : `A ${pretty(x.documentType)}.`);
  }

  // 4. institution against the enrolment credential
  if (!ctx.expectedInstitution) {
    check("INSTITUTION", "Institution matches enrolment", "skip", "No enrolment record to compare against.");
  } else if (!x.institution) {
    add("NO_INSTITUTION", "warn", 10, "No institution name found on the document.");
    check("NO_INSTITUTION", "Institution matches enrolment", "warn", `No institution on the document. Enrolled at "${ctx.expectedInstitution}".`);
  } else if (!institutionsMatch(x.institution, ctx.expectedInstitution)) {
    const msg = `Document is from "${x.institution}", but the student is enrolled at "${ctx.expectedInstitution}".`;
    add("INSTITUTION_MISMATCH", "high", 35, msg);
    check("INSTITUTION_MISMATCH", "Institution matches enrolment", "fail", msg);
  } else {
    check("INSTITUTION", "Institution matches enrolment", "pass",
      `Document says "${x.institution}"; the on-chain enrolment credential says "${ctx.expectedInstitution}".`);
  }

  // 5. student name
  if (!ctx.expectedStudentName || !x.studentName) {
    check("NAME", "Name matches student", ctx.expectedStudentName ? "warn" : "skip",
      ctx.expectedStudentName ? "No name found on the document." : "No student name to compare against.");
  } else if (!namesMatch(x.studentName, ctx.expectedStudentName)) {
    const msg = `Name on document ("${x.studentName}") doesn't match the student ("${ctx.expectedStudentName}").`;
    add("NAME_MISMATCH", "high", 25, msg);
    check("NAME_MISMATCH", "Name matches student", "fail", msg);
  } else {
    check("NAME", "Name matches student", "pass", `Document says "${x.studentName}"; the scholarship belongs to "${ctx.expectedStudentName}".`);
  }

  // 6. date: not in the future, not long before the scholarship existed
  const d = x.date ? new Date(x.date) : null;
  if (!d || Number.isNaN(d.getTime())) {
    add("NO_DATE", "info", 5, "No date found on the document.");
    check("NO_DATE", "Date is plausible", "warn", "No date found on the document.");
  } else {
    const day = 86_400_000;
    const opened = ctx.scholarshipCreatedAt.toISOString().slice(0, 10);
    if (d.getTime() > ctx.now.getTime() + 2 * day) {
      add("FUTURE_DATE", "high", 30, `Document is dated in the future (${x.date}).`);
      check("FUTURE_DATE", "Date is plausible", "fail", `Dated ${x.date}, which is in the future.`);
    } else if (d.getTime() < ctx.scholarshipCreatedAt.getTime() - 365 * day) {
      add("STALE_DATE", "warn", 15, `Document is dated ${x.date}, over a year before the scholarship opened.`);
      check("STALE_DATE", "Date is plausible", "warn", `Dated ${x.date}, over a year before the scholarship opened (${opened}).`);
    } else {
      check("DATE", "Date is plausible", "pass", `Dated ${x.date}: not in the future, and within a year of the scholarship opening (${opened}).`);
    }
  }

  // 7. amount on receipts
  if (x.documentType !== "fee_receipt") {
    check("AMOUNT", "Amount stated", "skip", "Only checked on fee receipts.");
  } else if (x.amount === null) {
    add("NO_AMOUNT", "info", 8, "Receipt has no readable amount.");
    check("NO_AMOUNT", "Amount stated", "warn", "Receipt has no readable amount.");
  } else {
    check("AMOUNT", "Amount stated", "pass", `${x.currency ?? ""} ${x.amount.toLocaleString("en-IN")} paid.`.trim());
  }

  const riskScore = Math.min(100, flags.reduce((s, f) => s + f.weight, 0));
  const recommendation: "approve" | "review" | "reject" =
    riskScore < 25 ? "approve" : riskScore < 60 ? "review" : "reject";
  return { riskScore, recommendation, flags, checks };
}
