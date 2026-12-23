export type Round = {
  round?: string; amount?: string; date?: string; leads?: string; valuation?: string; source?: string;
};
export type Exit = {
  type?: string; acquirer?: string; date?: string; value?: string; state?: string; source?: string;
};
export type Acquisition = { target: string; what?: string; field?: string; core?: boolean; date: string; source: string };
export type Company = {
  id: number;
  name: string;
  website: string | null;
  sector: string;
  description: string;
  geo: string | null;
  founded: number | null;
  stage: string | null;
  raised: string | null;
  raisedUsdM: number | null;
  raisedBasis?: "total" | "latest_round" | "estimate";
  aliases?: string[];
  investors: string[];
  lastRound: Round | null;
  exit: Exit | null;
  status: "tracking" | "leader" | "written_up" | "exited" | "shut_down";
  writeUp: string | null;
  note: string;
  dateAdded: string | null;
  lastVerified: string | null;
  verifiedBy: string;
  confidence: string | null;
  sources: string[];
  /** Companies this one has bought, each with its source. */
  acquisitions?: Acquisition[];
};
export type Sector = { id: string; name: string; short: string; description: string; color?: string | null };
export type Change = { company: string; sector: string; kind: string; headline: string; date: string; source?: string };
export type EditionSummary = {
  number: number; date: string; kind: string; checked: number; applied: number; held: number; headlines: string[];
};
export type Candidate = {
  date: string; name: string; tier: string; score: number; sector: string; oneLiner: string; website?: string | null;
};
export type ObservatoryData = {
  schema: number;
  generatedAt: string;
  thesis: {
    fund: string; name: string; coreBelief: string; updated: string; stage: string;
    geography: { primary?: string[]; secondary?: string[] };
    sectors: Sector[];
    lenses: string[];
  };
  edition: { number: number; date: string; kind: string; checked: number; applied: number; held: number; note?: string } | null;
  changes: Change[];
  editions: EditionSummary[];
  /** Every applied change, newest edition first. Absent in files published before Dec 2026. */
  history?: (Change & { edition: string })[];
  /** Monthly editions the engine has built, newest first. */
  reports?: { month: string; through?: string; pages?: number }[];
  companies: Company[];
  candidates: Candidate[];
  heldForReview: number;
  /** Reviewed mini-memos, keyed by company slug. */
  memos?: Record<string, Memo>;
  /** Memos written by a person: listed, not reproduced. */
  writtenMemos?: Record<string, { date: string; title: string; availability: string }>;
  contact?: { linkedin?: string; email?: string };
  /** Dated calls and how each has played out. Absent in files published before 22 Dec 2026. */
  calls?: Call[];
  /** The bar a scout find must clear to join the map on its own, and the calibration it rests on. */
  scout?: { autoAdd: boolean; addThreshold: number | null; requireTrack: boolean;
    calibration: { date: string; n: number; min: number; lowerQuartile: number; median: number; upperQuartile: number; max: number } | null };
  method: { schedule: string; requireSourceMatch: boolean; excludedCount: number };
  audit?: { date: string; passed: number; checked: number; unreadable?: number; notStated?: number } | null;
};

export type Call = {
  id: string;
  /** YYYY-MM or YYYY-MM-DD */
  date: string;
  /** "public record": the date is a commit anyone can check. "author": the author's own date. */
  dated: "public record" | "author";
  title: string;
  company: string | null;
  sector: string;
  call: string;
  status: "open" | "early support" | "played out" | "wrong";
  outcome: { date: string; text: string; source: string | null } | null;
  caveat: string;
};

export type Memo = {
  company: string;
  date: string;
  permission: string;
  fit: string;
  moat: string;
  mustBeTrue: string[];
  questions: string[];
  acquirers: string;
  scores?: Record<string, number | null>;
};
