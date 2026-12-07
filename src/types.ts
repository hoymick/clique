export type Rules = {
  source: string;
  yes: string;
  no: string;
  signature?: string;
};
export type Position = { yes: number; no: number; claimed: boolean };
export type Market = {
  id: string;
  title: string;
  category: string;
  description: string;
  creator: string;
  authority?: string;
  source?: string;
  commitEnd: number;
  marketEnd: number;
  yes: number;
  no: number;
  target: number;
  backers: number;
  launched: boolean;
  marketAddress?: string;
  demo: boolean;
  rules?: Rules;
  positions?: Record<string, Position>;
  events?: ProposalEvent[];
  evidence?: Evidence[];
  simulatedSupport?: boolean;
};
export type Mode = "demo" | "devnet" | "mainnet";
export type Proposal = {
  title: string;
  target: number;
  commitHours: number;
  marketHours: number;
  category: string;
  rules: Rules;
};

export type ProposalEvent = {
  kind: "create" | "commit" | "launch" | "claim" | "refund";
  at: number | null;
  signature?: string;
  position?: string;
  side?: "yes" | "no";
  units?: number;
};

export type EvidenceInput = {
  market: "Phoenix SOL";
  priceType: "mark" | "index";
  value: string;
  quote: "USD" | "USDC";
  source: string;
  observedAt: number;
  corrects?: string;
};

export type Evidence = EvidenceInput & {
  submitter: string;
  uploadedAt: number | null;
  signature: string;
};

export type ProposalHistory = {
  events: ProposalEvent[];
  evidence: Evidence[];
  rules: Rules | null;
  complete: boolean;
};
