import { formatEther } from "viem";
import { BPS, COMPLETION_BONUS_BPS, type ScholarshipDTO } from "@fundmeup/shared";

/** ETH with sensible precision: 0.0045 ETH, 1.2 ETH. */
export function eth(wei: string | bigint, digits = 4) {
  const n = Number(formatEther(BigInt(wei)));
  if (n === 0) return "0";
  if (n < 0.0001) return "<0.0001";
  return n.toLocaleString("en-US", { maximumFractionDigits: n >= 1 ? 3 : digits });
}

export const short = (addr: string | null | undefined) => (addr ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : "");
export const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 1 : 0)}%`;

export function ago(iso: string) {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export const dateShort = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Mirrors FundMeUp.unlocked(): what the student is entitled to so far. */
export function money(s: Pick<ScholarshipDTO, "raised" | "goal" | "approvedBps" | "status" | "withdrawn" | "refunded">) {
  const raised = BigInt(s.raised);
  const goal = BigInt(s.goal);
  const entitled = (raised * BigInt(s.approvedBps)) / BigInt(BPS);
  const unlocked = s.status === "completed" ? raised : entitled - (entitled * BigInt(COMPLETION_BONUS_BPS)) / BigInt(BPS);
  const escrowed = raised - BigInt(s.withdrawn) - BigInt(s.refunded);
  return {
    raised,
    goal,
    unlocked,
    bonusHeld: s.status === "completed" ? 0n : entitled - unlocked,
    escrowed,
    fundedRatio: goal === 0n ? 0 : Number((raised * 10000n) / goal) / 10000,
    remaining: goal > raised ? goal - raised : 0n,
  };
}

export const EVENT_COPY: Record<string, (d: Record<string, unknown>) => string> = {
  ScholarshipCreated: () => "Scholarship opened",
  Funded: () => "Donation into escrow",
  ProofSubmitted: (d) => `Proof submitted for milestone ${Number(d.milestone) + 1}`,
  MilestoneApproved: (d) => `Milestone ${Number(d.milestone) + 1} approved (AI risk ${d.riskScore})`,
  MilestoneRejected: (d) => `Milestone ${Number(d.milestone) + 1} sent back: ${d.reason}`,
  ScholarshipCompleted: () => "All milestones done, bonus released",
  ScholarshipCancelled: (d) => `Cancelled: ${d.reason}`,
  Withdrawn: () => "Student withdrew released funds",
  Refunded: () => "Donor refunded",
  StudentVerified: (d) => `Student verified at ${d.institution}`,
  VerificationRevoked: () => "Student credential revoked",
};
