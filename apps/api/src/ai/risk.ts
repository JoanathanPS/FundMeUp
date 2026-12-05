import type { ProofExtraction, RiskFlag } from "@fundmeup/shared";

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

/**
 * Explainable risk score: each rule adds weight and a human-readable flag the verifier
 * sees. 0 = nothing suspicious, 100 = almost certainly not valid proof. Deterministic,
 * so it is unit-testable and the same document always scores the same.
 */
export function scoreRisk(x: ProofExtraction, ctx: RiskContext) {
  const flags: RiskFlag[] = [];
  const add = (code: string, severity: RiskFlag["severity"], weight: number, message: string) =>
    flags.push({ code, severity, weight, message });

  if (ctx.duplicateOf.length) {
    const d = ctx.duplicateOf[0]!;
    add("DUPLICATE_DOCUMENT", "high", 60,
      `This exact file was already submitted for scholarship #${d.scholarshipId}, milestone ${d.milestone + 1}.`);
  }

  if (x.confidence < 0.35) add("LOW_CONFIDENCE", "warn", 25, "Document is hard to read or incomplete.");
  else if (x.confidence < 0.6) add("PARTIAL_READ", "info", 10, "Some fields could not be read.");

  if (x.documentType === "other") {
    add("NOT_EDUCATION_DOC", "high", 30, "Doesn't look like a receipt, marksheet or enrolment letter.");
  } else {
    const expected = EXPECTED_TYPE.find(([re]) => re.test(ctx.milestoneTitle))?.[1];
    if (expected && !expected.includes(x.documentType)) {
      add("TYPE_MISMATCH", "warn", 15,
        `A ${x.documentType.replace("_", " ")} doesn't usually prove "${ctx.milestoneTitle}".`);
    }
  }

  if (ctx.expectedInstitution) {
    if (!x.institution) add("NO_INSTITUTION", "warn", 10, "No institution name found on the document.");
    else if (!institutionsMatch(x.institution, ctx.expectedInstitution)) {
      add("INSTITUTION_MISMATCH", "high", 35,
        `Document is from "${x.institution}", but the student is enrolled at "${ctx.expectedInstitution}".`);
    }
  }

  if (ctx.expectedStudentName && x.studentName && !namesMatch(x.studentName, ctx.expectedStudentName)) {
    add("NAME_MISMATCH", "high", 25,
      `Name on document ("${x.studentName}") doesn't match the student ("${ctx.expectedStudentName}").`);
  }

  if (x.date) {
    const d = new Date(x.date);
    if (!Number.isNaN(d.getTime())) {
      const day = 86_400_000;
      if (d.getTime() > ctx.now.getTime() + 2 * day) add("FUTURE_DATE", "high", 30, `Document is dated in the future (${x.date}).`);
      else if (d.getTime() < ctx.scholarshipCreatedAt.getTime() - 365 * day)
        add("STALE_DATE", "warn", 15, `Document is dated ${x.date}, over a year before the scholarship opened.`);
    }
  } else {
    add("NO_DATE", "info", 5, "No date found on the document.");
  }

  if (x.documentType === "fee_receipt" && x.amount === null) {
    add("NO_AMOUNT", "info", 8, "Receipt has no readable amount.");
  }

  const riskScore = Math.min(100, flags.reduce((s, f) => s + f.weight, 0));
  const recommendation: "approve" | "review" | "reject" =
    riskScore < 25 ? "approve" : riskScore < 60 ? "review" : "reject";
  return { riskScore, recommendation, flags };
}
