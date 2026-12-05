/** Shapes returned by the API. Amounts are wei as decimal strings (JSON-safe bigint). */

export type ScholarshipStatus = "active" | "completed" | "cancelled";
export type MilestoneState = "pending" | "submitted" | "approved" | "rejected";

export type ScholarshipMetadata = {
  title: string;
  story: string;
  institution: string;
  program: string;
  studentName: string;
  location?: string;
  milestones: { title: string; description: string }[];
};

export type MilestoneDTO = {
  index: number;
  bps: number;
  state: MilestoneState;
  riskScore: number | null;
  proofUri: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  rejectReason: string | null;
  title: string;
  description: string;
  review: ProofReviewDTO | null;
};

export type ScholarshipDTO = {
  id: number;
  student: string;
  goal: string;
  raised: string;
  withdrawn: string;
  refunded: string;
  deadline: string;
  status: ScholarshipStatus;
  currentMilestone: number;
  approvedBps: number;
  donorCount: number;
  metadataUri: string;
  metadata: ScholarshipMetadata | null;
  createdAt: string;
  createdTx: string;
  isDemo: boolean;
  milestones: MilestoneDTO[];
};

export type FeedEventDTO = {
  id: string;
  name: string;
  scholarshipId: number | null;
  actor: string | null;
  amount: string | null;
  txHash: string;
  blockNumber: number;
  blockTime: string;
  data: Record<string, unknown>;
};

export type RiskFlag = {
  code: string;
  severity: "info" | "warn" | "high";
  message: string;
  weight: number;
};

export type ProofExtraction = {
  documentType: string;
  institution: string | null;
  studentName: string | null;
  amount: number | null;
  currency: string | null;
  date: string | null;
  summary: string;
  confidence: number;
};

export type ProofReviewDTO = {
  cid: string;
  scholarshipId: number;
  milestone: number;
  riskScore: number;
  recommendation: "approve" | "review" | "reject";
  flags: RiskFlag[];
  extraction: ProofExtraction;
  extractor: string;
  mime: string;
  createdAt: string;
};

export type StatsDTO = {
  totalRaised: string;
  /** Unlocked for students by approved milestones (withdrawn or not). */
  totalReleased: string;
  totalWithdrawn: string;
  totalRefunded: string;
  escrowed: string;
  scholarships: number;
  donors: number;
  milestonesApproved: number;
  studentsVerified: number;
  indexedBlock: number;
  headBlock: number;
};
