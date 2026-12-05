import { describe, expect, it } from "vitest";
import { cidV1Raw, fromUri, toUri } from "../src/lib/cid";
import { institutionsMatch, namesMatch, scoreRisk } from "../src/ai/risk";
import { extract, parseDocumentText } from "../src/ai/extract";
import { SAMPLE_DOCS } from "../src/scripts/demo-data";
import type { ProofExtraction } from "@fundmeup/shared";

describe("cid", () => {
  it("produces a CIDv1 raw sha2-256 (bafkrei...) that is stable and content-addressed", () => {
    const a = cidV1Raw(new TextEncoder().encode("hello"));
    // known value: `ipfs add --cid-version 1 --raw-leaves` of "hello"
    expect(a).toBe("bafkreibm6jg3ux5qumhcn2b3flc3tyu6dmlb4xa7u5bf44yegnrjhc4yeq");
    expect(cidV1Raw(new TextEncoder().encode("hello!"))).not.toBe(a);
    expect(fromUri(toUri(a))).toBe(a);
  });
});

describe("institution matching", () => {
  it.each([
    ["IIT Madras", "Indian Institute of Technology Madras", true],
    ["INDIAN INSTITUTE OF TECHNOLOGY MADRAS", "IIT Madras", true],
    ["NIT Tiruchirappalli", "National Institute of Technology Tiruchirappalli", true],
    ["University of Hyderabad", "UNIVERSITY OF HYDERABAD", true],
    ["IIT Madras", "IIT Bombay", false],
    ["Sunrise Coaching Centre", "IIT Madras", false],
    ["St. John's College of Nursing", "Indian Institute of Technology Madras", false],
  ])("%s ~ %s -> %s", (a, b, expected) => {
    expect(institutionsMatch(a, b)).toBe(expected);
  });

  it("matches names on overlapping tokens", () => {
    expect(namesMatch("PRIYA RAMAN", "Priya Raman")).toBe(true);
    expect(namesMatch("R. Kumar", "Priya Raman")).toBe(false);
  });
});

const clean: ProofExtraction = {
  documentType: "fee_receipt",
  institution: "Indian Institute of Technology Madras",
  studentName: "Priya Raman",
  amount: 112500,
  currency: "INR",
  date: "2026-07-14",
  summary: "",
  confidence: 0.9,
};
const ctx = {
  expectedInstitution: "IIT Madras",
  expectedStudentName: "Priya Raman",
  milestoneTitle: "Semester 1 fees",
  scholarshipCreatedAt: new Date("2026-06-01"),
  now: new Date("2026-08-01"),
  duplicateOf: [],
};

describe("risk engine", () => {
  it("scores a matching receipt as clean", () => {
    const r = scoreRisk(clean, ctx);
    expect(r.riskScore).toBe(0);
    expect(r.recommendation).toBe("approve");
  });

  it("flags reuse of the same file across scholarships", () => {
    const r = scoreRisk(clean, { ...ctx, duplicateOf: [{ scholarshipId: 7, milestone: 0 }] });
    expect(r.flags.map((f) => f.code)).toContain("DUPLICATE_DOCUMENT");
    expect(r.recommendation).toBe("reject");
  });

  it("flags wrong institution, wrong name and future dates, and caps at 100", () => {
    const r = scoreRisk(
      { ...clean, institution: "Sunrise Coaching Centre", studentName: "R. Kumar", date: "2029-03-03" },
      ctx,
    );
    expect(r.flags.map((f) => f.code)).toEqual(
      expect.arrayContaining(["INSTITUTION_MISMATCH", "NAME_MISMATCH", "FUTURE_DATE"]),
    );
    expect(r.riskScore).toBe(90);
    expect(scoreRisk({ ...clean, institution: "X Academy", studentName: "Nobody Else", date: "2030-01-01", documentType: "other", confidence: 0.1 }, { ...ctx, duplicateOf: [{ scholarshipId: 1, milestone: 0 }] }).riskScore).toBe(100);
  });

  it("reports every rule as a check, passes included, with the values compared", () => {
    const r = scoreRisk(clean, ctx);
    const ran = r.checks.filter((c) => c.status !== "skip");
    expect(ran.length).toBeGreaterThanOrEqual(6);
    expect(ran.every((c) => c.status === "pass")).toBe(true);
    const inst = r.checks.find((c) => c.label === "Institution matches enrolment")!;
    expect(inst.detail).toContain(ctx.expectedInstitution!);
    const bad = scoreRisk({ ...clean, institution: "Sunrise Coaching Centre" }, ctx);
    expect(bad.checks.find((c) => c.code === "INSTITUTION_MISMATCH")?.status).toBe("fail");
    // one failing check per flag that carries weight
    expect(bad.checks.filter((c) => c.status === "fail").length).toBe(bad.flags.filter((f) => f.severity === "high").length);
  });

  it("checks the document type fits the milestone", () => {
    const r = scoreRisk({ ...clean, documentType: "id_card" }, ctx);
    expect(r.flags.map((f) => f.code)).toContain("TYPE_MISMATCH");
  });
});

describe("rule-based extractor", () => {
  it("parses receipt text", () => {
    const x = parseDocumentText(
      "NATIONAL INSTITUTE OF TECHNOLOGY TIRUCHIRAPPALLI\nStudent Name: Arjun Mehta\nTotal Amount Paid: INR 68,400.00\nDate: 02/08/2026",
    );
    expect(x).toMatchObject({ documentType: "fee_receipt", studentName: "Arjun Mehta", amount: 68400, currency: "INR", date: "2026-08-02" });
  });

  it("reads the generated sample PDFs end to end", async () => {
    const { extraction } = await extract(SAMPLE_DOCS["marksheet-uoh.pdf"]!.pdf(), "application/pdf");
    expect(extraction.documentType).toBe("marksheet");
    expect(extraction.institution).toMatch(/UNIVERSITY OF HYDERABAD/);
    expect(extraction.studentName).toBe("Fatima Sheikh");
    expect(extraction.date).toBe("2026-11-21");
  });

  it("sends images to manual review without an AI key", async () => {
    const { extraction } = await extract(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), "image/png");
    expect(extraction.confidence).toBeLessThan(0.35);
  });
});
