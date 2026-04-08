// Phase 1 — Local transcript analysis (no API calls)

import * as fs from 'fs';
import {
  TranscriptDigest,
  TranscriptLine,
  ContentBlock,
  WasteSignal,
  PromptSignal,
  SessionType,
  Config,
} from './types';

// ── Public API ──────────────────────────────────────────────────

export function parseTranscriptFile(transcriptPath: string, config: Config): TranscriptDigest {
  const raw = fs.readFileSync(transcriptPath, 'utf-8');
  const lines: TranscriptLine[] = raw
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean) as TranscriptLine[];

  return analyzeTranscript(lines, config);
}

// ── Core analysis ───────────────────────────────────────────────

interface ToolCall {
  turn: number;
  name: string;
  id?: string;
  input: Record<string, unknown>;
}

function analyzeTranscript(lines: TranscriptLine[], config: Config): TranscriptDigest {
  const wasteSignals: WasteSignal[] = [];
  const promptSignals: PromptSignal[] = [];

  const fileReadMap = new Map<string, number[]>(); // filepath → turn indices
  const searchPatterns = new Map<string, number[]>(); // key → turn indices
  const filesAccessed = new Set<string>();
  const toolCalls: ToolCall[] = [];
  const pendingToolUses = new Map<string, ToolCall>();

  let totalToolCalls = 0;
  let errorCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const blocks = contentBlocks(line);

    if (line.type === 'assistant') {
      for (const b of blocks) {
        if (b.type !== 'tool_use' || !b.name) continue;
        totalToolCalls++;
        const tc: ToolCall = { turn: i, name: b.name, id: b.id, input: b.input ?? {} };
        toolCalls.push(tc);
        if (b.id) pendingToolUses.set(b.id, tc);

        // Track file reads
        if (b.name === 'Read' && b.input?.file_path) {
          const p = b.input.file_path as string;
          filesAccessed.add(p);
          pushToMap(fileReadMap, p, i);
        }

        // Track searches
        if ((b.name === 'Grep' || b.name === 'Glob') && b.input?.pattern) {
          pushToMap(searchPatterns, `${b.name}:${b.input.pattern}`, i);
        }

        // Track written/edited files
        if ((b.name === 'Edit' || b.name === 'Write') && b.input?.file_path) {
          filesAccessed.add(b.input.file_path as string);
        }
      }
    }

    if (line.type === 'user') {
      for (const b of blocks) {
        if (b.type !== 'tool_result') continue;

        // Count errors
        if (b.is_error) errorCount++;

        // Match tool result to its tool_use for full-read detection
        if (b.tool_use_id) {
          const tc = pendingToolUses.get(b.tool_use_id);
          if (tc && tc.name === 'Read' && !tc.input.offset && !tc.input.limit) {
            const resultText = typeof b.content === 'string' ? b.content : '';
            const lineCount = resultText.split('\n').length;
            if (lineCount > config.analysis.fullReadLineThreshold) {
              wasteSignals.push({
                type: 'full-read',
                description: `Full read of ${shortPath(tc.input.file_path as string)} (${lineCount} lines) without offset/limit`,
                turns: [tc.turn],
                estimatedTokenCost: Math.ceil(resultText.length / 4),
              });
            }
          }
          pendingToolUses.delete(b.tool_use_id);
        }
      }
    }
  }

  // ── Waste: duplicate file reads ───────────────────────────────
  for (const [path, turns] of fileReadMap) {
    if (turns.length <= 1) continue;
    wasteSignals.push({
      type: 'duplicate-read',
      description: `${shortPath(path)} read ${turns.length} times`,
      turns,
      estimatedTokenCost: (turns.length - 1) * 400,
    });
  }

  // ── Waste: redundant searches ─────────────────────────────────
  for (const [key, turns] of searchPatterns) {
    if (turns.length <= 1) continue;
    wasteSignals.push({
      type: 'redundant-search',
      description: `${key} searched ${turns.length} times`,
      turns,
      estimatedTokenCost: (turns.length - 1) * 150,
    });
  }

  // ── Waste: Bash used instead of dedicated tools ───────────────
  const bashPatterns: { re: RegExp; tool: string }[] = [
    { re: /^(grep|rg)\s/, tool: 'Grep' },
    { re: /^(cat|head|tail)\s/, tool: 'Read' },
    { re: /^(find)\s/, tool: 'Glob' },
    { re: /^(sed|awk)\s/, tool: 'Edit' },
  ];

  for (const tc of toolCalls) {
    if (tc.name !== 'Bash' || !tc.input.command) continue;
    const cmd = String(tc.input.command).trim();
    for (const { re, tool } of bashPatterns) {
      if (!re.test(cmd)) continue;
      wasteSignals.push({
        type: 'bash-vs-tool',
        description: `Bash '${cmd.slice(0, 50)}…' — use ${tool} tool instead`,
        turns: [tc.turn],
        estimatedTokenCost: 100,
      });
      break;
    }
  }

  // ── Waste: error roundtrips ───────────────────────────────────
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].type !== 'user') continue;
    const blocks = contentBlocks(lines[i]);
    const errors = blocks.filter((b) => b.type === 'tool_result' && b.is_error);
    for (const _ of errors) {
      wasteSignals.push({
        type: 'error-roundtrip',
        description: `Tool error at turn ${i} required recovery`,
        turns: [i],
        estimatedTokenCost: 300,
      });
    }
  }

  // ── Waste: context bloat (large tool outputs) ─────────────────
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].type !== 'user') continue;
    for (const b of contentBlocks(lines[i])) {
      if (b.type !== 'tool_result' || typeof b.content !== 'string') continue;
      const tokens = Math.ceil(b.content.length / 4);
      if (tokens > config.analysis.contextBloatTokens) {
        wasteSignals.push({
          type: 'context-bloat',
          description: `Tool output ~${tokens} tokens (threshold: ${config.analysis.contextBloatTokens})`,
          turns: [i],
          estimatedTokenCost: tokens - config.analysis.contextBloatTokens,
        });
      }
    }
  }

  // ── Prompt: clarification loops ───────────────────────────────
  detectClarificationLoops(lines, promptSignals);

  // ── Prompt: multi-turn collapse candidates ────────────────────
  detectMultiTurnCollapse(lines, promptSignals, config);

  // ── Prompt: missing context (broad exploration before edit) ───
  detectMissingContext(lines, promptSignals);

  // ── Metadata ──────────────────────────────────────────────────
  const timestamps = lines.map((l) => new Date(l.timestamp).getTime()).filter((t) => !isNaN(t));
  const duration =
    timestamps.length > 1 ? (Math.max(...timestamps) - Math.min(...timestamps)) / 1000 : 0;

  return {
    sessionId: lines[0]?.sessionId ?? 'unknown',
    sessionType: classifySession(lines, toolCalls),
    duration: Math.round(duration),
    totalTurns: lines.length,
    totalToolCalls,
    errorRate: totalToolCalls > 0 ? round2(errorCount / totalToolCalls) : 0,
    wasteSignals,
    promptSignals,
    topFiles: [...filesAccessed].slice(0, 10),
    summary: buildSummary(duration, lines.length, totalToolCalls, errorCount, wasteSignals, promptSignals),
  };
}

// ── Prompt signal detectors ─────────────────────────────────────

function detectClarificationLoops(lines: TranscriptLine[], out: PromptSignal[]): void {
  let streak = 0;
  let startTurn = -1;

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].type !== 'assistant') continue;
    const blocks = contentBlocks(lines[i]);
    const hasToolUse = blocks.some((b) => b.type === 'tool_use');
    const hasQuestion = blocks.some(
      (b) => b.type === 'text' && b.text && /\?\s*$/.test(b.text.trim()),
    );

    if (hasQuestion && !hasToolUse) {
      if (streak === 0) startTurn = i;
      streak++;
    } else {
      if (streak >= 2) {
        out.push({
          type: 'clarification-loop',
          description: `${streak} clarification questions before acting (turns ${startTurn}–${i - 1})`,
          turns: range(startTurn, startTurn + streak),
        });
      }
      streak = 0;
    }
  }
}

function detectMultiTurnCollapse(
  lines: TranscriptLine[],
  out: PromptSignal[],
  config: Config,
): void {
  let seqStart = -1;
  let seqLen = 0;

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].type !== 'assistant') continue;
    const tools = contentBlocks(lines[i]).filter((b) => b.type === 'tool_use');

    if (tools.length === 1) {
      if (seqStart === -1) seqStart = i;
      seqLen++;
    } else {
      if (seqLen >= config.analysis.multiTurnCollapseMinTurns) {
        out.push({
          type: 'multi-turn-collapse',
          description: `${seqLen} sequential single-tool turns could be collapsed`,
          turns: range(seqStart, seqStart + seqLen),
        });
      }
      seqStart = -1;
      seqLen = 0;
    }
  }

  // Flush trailing sequence
  if (seqLen >= config.analysis.multiTurnCollapseMinTurns) {
    out.push({
      type: 'multi-turn-collapse',
      description: `${seqLen} sequential single-tool turns could be collapsed`,
      turns: range(seqStart, seqStart + seqLen),
    });
  }
}

function detectMissingContext(lines: TranscriptLine[], out: PromptSignal[]): void {
  let explorationTurns = 0;
  let firstEditTurn = -1;

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].type !== 'assistant') continue;
    const blocks = contentBlocks(lines[i]);
    const hasEdit = blocks.some(
      (b) => b.type === 'tool_use' && (b.name === 'Edit' || b.name === 'Write'),
    );
    const hasExploration = blocks.some(
      (b) => b.type === 'tool_use' && (b.name === 'Read' || b.name === 'Grep' || b.name === 'Glob'),
    );

    if (hasEdit && firstEditTurn === -1) {
      firstEditTurn = i;
      break;
    }
    if (hasExploration) explorationTurns++;
  }

  if (explorationTurns > 5 && firstEditTurn > 0) {
    out.push({
      type: 'missing-context',
      description: `${explorationTurns} exploration turns before first edit at turn ${firstEditTurn}. Prompt may lack target file/function specificity.`,
      turns: range(0, explorationTurns),
    });
  }
}

// ── Session classification ──────────────────────────────────────

function classifySession(lines: TranscriptLine[], toolCalls: ToolCall[]): SessionType {
  const firstUser = lines.find((l) => l.type === 'user');
  if (!firstUser) return 'other';

  const text =
    typeof firstUser.message.content === 'string'
      ? firstUser.message.content
      : (firstUser.message.content as ContentBlock[]).find((b) => b.type === 'text')?.text ?? '';

  const lower = text.toLowerCase();

  if (/\b(fix|bug|error|issue|broken|crash|fail)\b/.test(lower)) return 'debug';
  if (/\b(refactor|rename|move|reorganize|clean\s*up|restructure)\b/.test(lower)) return 'refactor';
  if (/\b(review|pr|pull\s*request|check|audit)\b/.test(lower)) return 'review';
  if (/\b(add|create|build|implement|new|feature)\b/.test(lower)) return 'new-feature';

  const edits = toolCalls.filter((tc) => tc.name === 'Edit' || tc.name === 'Write');
  if (edits.length > 5) return 'new-feature';

  return 'other';
}

// ── Helpers ─────────────────────────────────────────────────────

function contentBlocks(line: TranscriptLine): ContentBlock[] {
  if (Array.isArray(line.message.content)) return line.message.content as ContentBlock[];
  if (typeof line.message.content === 'string')
    return [{ type: 'text', text: line.message.content }];
  return [];
}

function shortPath(p: string): string {
  return p.split('/').slice(-2).join('/');
}

function pushToMap(map: Map<string, number[]>, key: string, val: number): void {
  const arr = map.get(key) ?? [];
  arr.push(val);
  map.set(key, arr);
}

function range(start: number, end: number): number[] {
  return Array.from({ length: end - start }, (_, i) => start + i);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildSummary(
  duration: number,
  totalTurns: number,
  totalToolCalls: number,
  errorCount: number,
  waste: WasteSignal[],
  prompt: PromptSignal[],
): string {
  const parts = [`Session: ${totalTurns} turns, ${totalToolCalls} tool calls, ${Math.round(duration)}s.`];
  if (waste.length > 0) {
    const totalCost = waste.reduce((s, w) => s + w.estimatedTokenCost, 0);
    parts.push(`${waste.length} waste signals (~${totalCost} tokens).`);
  }
  if (prompt.length > 0) parts.push(`${prompt.length} prompt improvement opportunities.`);
  if (errorCount > 0) parts.push(`${errorCount} tool errors.`);
  return parts.join(' ');
}
