// Session Intelligence — Shared TypeScript Interfaces

export type SessionType = 'refactor' | 'new-feature' | 'debug' | 'review' | 'other';
export type SessionTag = 'token-waste' | 'prompt-vague' | 'good-session' | 'tool-misuse' | 'context-gap';
export type PromotionLevel = 'new' | 'observed' | 'promoted';
export type LearnCategory = 'token-waste' | 'prompt' | 'tool-use' | 'architecture';
export type Severity = 'low' | 'medium' | 'high';

// ── Phase 1 output ──────────────────────────────────────────────

export interface WasteSignal {
  type: 'duplicate-read' | 'full-read' | 'error-roundtrip' | 'redundant-search' | 'bash-vs-tool' | 'context-bloat';
  description: string;
  turns: number[];
  estimatedTokenCost: number;
}

export interface PromptSignal {
  type: 'clarification-loop' | 'multi-turn-collapse' | 'missing-context';
  description: string;
  turns: number[];
}

export interface TranscriptDigest {
  sessionId: string;
  sessionType: SessionType;
  duration: number;
  totalTurns: number;
  totalToolCalls: number;
  errorRate: number;
  wasteSignals: WasteSignal[];
  promptSignals: PromptSignal[];
  topFiles: string[];
  summary: string;
}

// ── Phase 2 output ──────────────────────────────────────────────

export interface BeforeAfterExample {
  context: string;
  before: string;
  after: string;
}

export interface BriefLearning {
  text: string;
  category: LearnCategory;
  severity: Severity;
  sessionCount: number;
  promotionLevel: PromotionLevel;
  lastSeen: string; // ISO date
  example?: BeforeAfterExample;
}

export interface DetailedFinding {
  title: string;
  severity: Severity;
  turns: number[];
  description: string;
  recommendation: string;
}

export interface SessionAnalysis {
  briefLearnings: BriefLearning[];
  detailedFindings: DetailedFinding[];
  scores: { efficiency: number; promptClarity: number; toolUse: number };
  sessionTag: SessionTag;
  beforeAfterExamples: BeforeAfterExample[];
}

// ── Persisted session file ──────────────────────────────────────

export interface SessionFile {
  date: string;
  sessionId: string;
  sessionType: SessionType;
  tag: SessionTag;
  scores: { efficiency: number; promptClarity: number; toolUse: number };
  duration: number;
  totalTurns: number;
  errorRate: number;
  digest: TranscriptDigest;
  analysis: SessionAnalysis;
}

// ── Configuration ───────────────────────────────────────────────

export interface Config {
  schemaVersion: number;
  sessionRetention: { maxFiles: number };
  skillMd: {
    maxEntries: number;
    promotionThreshold: number;
    decayAfterSessions: number;
  };
  analysis: {
    contextBloatTokens: number;
    fullReadLineThreshold: number;
    multiTurnCollapseMinTurns: number;
  };
  api: { model: string };
}

// ── Transcript JSONL types ──────────────────────────────────────

export interface ContentBlock {
  type: 'text' | 'tool_use' | 'tool_result';
  text?: string;
  name?: string;
  id?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  content?: string | ContentBlock[];
  is_error?: boolean;
}

export interface TranscriptLine {
  type: 'user' | 'assistant';
  message: {
    role: string;
    content: string | ContentBlock[];
    model?: string;
    usage?: {
      input_tokens: number;
      output_tokens: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
    };
  };
  uuid: string;
  timestamp: string;
  sessionId: string;
  cwd?: string;
  parentUuid?: string;
  isSidechain?: boolean;
}

// ── Stop hook stdin payload ─────────────────────────────────────

export interface StopHookPayload {
  session_id: string;
  transcript_path: string;
  cwd: string;
  permission_mode?: string;
  hook_event_name?: string;
}
