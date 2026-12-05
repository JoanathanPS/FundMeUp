import type { FeedEventDTO, ProofReviewDTO, ScholarshipDTO, StatsDTO } from "@fundmeup/shared";

export type Config = {
  chainId: number;
  fundMeUp: `0x${string}`;
  identity: `0x${string}`;
  explorer: string | null;
  aiExtractor: string;
};
export type Donor = { donor: string; amount: string; refunded: boolean; first_at: string };
export type ScholarshipDetail = ScholarshipDTO & { donors: Donor[] };
export type Me = {
  address: string | null;
  isVerifier?: boolean;
  isStudent?: boolean;
  credential?: { institution: string; ai_score: number; active: boolean } | null;
  application?: { id: number; status: string; institution: string; program: string; ai_score: number; review: unknown } | null;
};
export type Application = {
  id: number;
  address: string;
  institution: string;
  program: string;
  ai_score: number;
  doc_cid: string;
  mime: string;
  created_at: string;
  review: { flags: ProofReviewDTO["flags"]; checks?: ProofReviewDTO["checks"]; extraction: ProofReviewDTO["extraction"]; riskScore: number; studentName: string; recommendation: string };
};
export type DemoStatus = { verifier: { address: string; balance: string }; donor: { address: string; balance: string }; students: string[]; amounts: string[] };
export type TxResult = { hash: `0x${string}`; blockNumber: number };

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { credentials: "include", ...init });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

const post = <T>(path: string, data: unknown) =>
  call<T>(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });

export const api = {
  config: () => call<Config>("/config"),
  stats: () => call<StatsDTO>("/stats"),
  scholarships: (q: { status?: string; student?: string; donor?: string } = {}) =>
    call<ScholarshipDTO[]>(`/scholarships?${new URLSearchParams(q as Record<string, string>)}`),
  scholarship: (id: number) => call<ScholarshipDetail>(`/scholarships/${id}`),
  feed: (q: { scholarship?: number; actor?: string; limit?: number } = {}) =>
    call<FeedEventDTO[]>(`/feed?${new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]))}`),
  leaderboard: () => call<{ donor: string; total: string; scholarships: number }[]>("/leaderboard"),
  me: () => call<Me>("/me"),
  nonce: () => call<{ nonce: string }>("/auth/nonce"),
  verify: (message: string, signature: string) => post<{ address: string; isVerifier: boolean; isStudent: boolean }>("/auth/verify", { message, signature }),
  logout: () => post("/auth/logout", {}),
  metadata: (m: unknown) => post<{ cid: string; uri: string }>("/metadata", m),
  apply: (form: FormData) => call<{ id: number; review: unknown }>("/applications", { method: "POST", body: form }),
  proof: (form: FormData) => call<ProofReviewDTO & { uri: string }>("/proofs", { method: "POST", body: form }),
  queue: () => call<{ milestones: ScholarshipDTO[]; applications: Application[] }>("/verifier/queue"),
  rejectApplication: (id: number) => post(`/verifier/applications/${id}/reject`, {}),
  demoStatus: () => call<DemoStatus>("/demo/status"),
  demoDonate: (scholarshipId: number, amount: string) => post<TxResult>("/demo/donate", { scholarshipId, amount }),
  demoProof: (form: FormData) => call<TxResult & { review: ProofReviewDTO }>("/demo/proof", { method: "POST", body: form }),
  demoDecide: (scholarshipId: number, decision: "approve" | "reject", reason?: string) =>
    post<TxResult>("/demo/decide", { scholarshipId, decision, reason }),
};

export const fileUrl = (uri: string | null | undefined) =>
  uri?.startsWith("ipfs://") ? `/api/files/${uri.slice(7)}` : (uri ?? "#");
