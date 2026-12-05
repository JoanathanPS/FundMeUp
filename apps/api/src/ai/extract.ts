import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { ProofExtraction } from "@fundmeup/shared";
import { env } from "../env";

export type Extracted = { extraction: ProofExtraction; extractor: string };

const ExtractionSchema = z.object({
  documentType: z.enum([
    "fee_receipt",
    "marksheet",
    "enrollment_letter",
    "id_card",
    "invoice",
    "other",
  ]),
  institution: z.string().nullable(),
  studentName: z.string().nullable(),
  amount: z.number().nullable(),
  currency: z.string().nullable(),
  date: z.string().nullable().describe("ISO 8601 date (YYYY-MM-DD) printed on the document"),
  summary: z.string().describe("One sentence describing what the document proves"),
  confidence: z.number().describe("0-1: how legible and unambiguous the document is"),
});

const PROMPT = `You are checking a document a student uploaded as proof for an education scholarship milestone.
Extract the fields exactly as printed. Use null for anything not present; do not guess.
Amount is the total paid, as a number without separators. Currency as an ISO code (INR, USD...).
Lower confidence if the document is blurry, cropped, edited-looking, or not an education document.`;

let client: Anthropic | null = null;

/** Claude reads the document (PDF or image) and returns schema-validated fields. */
async function extractWithClaude(bytes: Uint8Array, mime: string): Promise<Extracted> {
  client ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const data = Buffer.from(bytes).toString("base64");
  const doc: Anthropic.ContentBlockParam =
    mime === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
      : {
          type: "image",
          source: { type: "base64", media_type: mime as "image/png" | "image/jpeg" | "image/webp", data },
        };

  const response = await client.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    output_config: { effort: "low", format: zodOutputFormat(ExtractionSchema) },
    messages: [{ role: "user", content: [doc, { type: "text", text: PROMPT }] }],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new Error(`extraction unavailable (${response.stop_reason})`);
  }
  const out = response.parsed_output;
  return {
    extraction: { ...out, confidence: Math.max(0, Math.min(1, out.confidence)) },
    extractor: "claude-opus-5-5",
  };
}

// ----------------------------------------------------------------- rule-based fallback

async function textOf(bytes: Uint8Array, mime: string): Promise<string | null> {
  if (mime === "text/plain") return Buffer.from(bytes).toString("utf8");
  if (mime === "application/pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: true });
    return text;
  }
  return null;
}

const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";

export function parseDocumentText(text: string): ProofExtraction {
  const t = text.replace(/\r/g, "");
  const lines = t.split(/\n|\s{3,}/).map((l) => l.trim()).filter(Boolean);
  const lower = t.toLowerCase();

  const documentType = /receipt|fee|tuition|paid/.test(lower)
    ? "fee_receipt"
    : /marks|grade|sgpa|cgpa|semester result|transcript/.test(lower)
      ? "marksheet"
      : /bonafide|enrol|admission|this is to certify/.test(lower)
        ? "enrollment_letter"
        : "other";

  const institution =
    lines.find((l) => /\b(university|institute|college|school|academy|iit|nit|iiit)\b/i.test(l)) ??
    null;

  const nameMatch = t.match(/(?:student(?:'s)?\s*name|name\s*of\s*(?:the\s*)?student|name)\s*[:\-]\s*([A-Za-z .]{3,60})/i);
  const studentName = nameMatch?.[1]?.trim().replace(/\s+/g, " ") ?? null;

  const amountMatch =
    t.match(/(?:total|amount|paid|fee)[^\d₹$]{0,25}(₹|rs\.?|inr|\$|usd)?\s*([\d,]+(?:\.\d{1,2})?)/i) ??
    t.match(/(₹|rs\.?|inr|\$|usd)\s*([\d,]+(?:\.\d{1,2})?)/i);
  const amount = amountMatch?.[2] ? Number(amountMatch[2].replace(/,/g, "")) : null;
  const sym = amountMatch?.[1]?.toLowerCase();
  const currency = sym ? (sym.includes("$") || sym === "usd" ? "USD" : "INR") : amount ? "INR" : null;

  let date: string | null = null;
  const iso = t.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  const dmy = t.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})\b/);
  const named = t.match(new RegExp(`\\b(\\d{1,2})\\s+(${MONTHS})[a-z]*\\.?,?\\s+(20\\d{2})`, "i"));
  if (iso) date = `${iso[1]}-${iso[2]}-${iso[3]}`;
  else if (dmy) date = `${dmy[3]}-${dmy[2]!.padStart(2, "0")}-${dmy[1]!.padStart(2, "0")}`;
  else if (named) {
    const m = MONTHS.split("|").indexOf(named[2]!.slice(0, 3).toLowerCase()) + 1;
    date = `${named[3]}-${String(m).padStart(2, "0")}-${named[1]!.padStart(2, "0")}`;
  }

  const found = [institution, studentName, amount, date].filter((v) => v !== null).length;
  return {
    documentType,
    institution,
    studentName,
    amount,
    currency,
    date,
    summary:
      documentType === "other"
        ? "Could not identify this as an education document."
        : `${documentType.replace("_", " ")} from ${institution ?? "an unknown institution"}`,
    confidence: Math.min(0.9, 0.2 + found * 0.175),
  };
}

export async function extract(bytes: Uint8Array, mime: string): Promise<Extracted> {
  if (env.ANTHROPIC_API_KEY && mime !== "text/plain") {
    try {
      return await extractWithClaude(bytes, mime);
    } catch (err) {
      console.warn("[ai] Claude extraction failed, using rule-based fallback:", (err as Error).message);
    }
  }
  const text = await textOf(bytes, mime).catch(() => null);
  if (!text?.trim()) {
    return {
      extractor: "rules-v1",
      extraction: {
        documentType: "other",
        institution: null,
        studentName: null,
        amount: null,
        currency: null,
        date: null,
        summary: "Image documents need the AI extractor; sent to manual review.",
        confidence: 0.1,
      },
    };
  }
  return { extraction: parseDocumentText(text), extractor: "rules-v1" };
}
