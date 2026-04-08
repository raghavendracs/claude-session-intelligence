#!/usr/bin/env node
// Session Intelligence — Stop hook entry point
// Reads hook payload from stdin, orchestrates Phase 1 + Phase 2, writes outputs.

import * as fs from 'fs';
import * as path from 'path';
import { StopHookPayload, Config } from './lib/types';
import { parseTranscriptFile } from './lib/transcript-parser';
import { analyzeWithClaude } from './lib/claude-analyzer';
import { updateSkillMd } from './lib/skill-updater';
import { writeSessionFile } from './lib/session-writer';

const VERSION = fs.existsSync(path.resolve(__dirname, '../../VERSION'))
  ? fs.readFileSync(path.resolve(__dirname, '../../VERSION'), 'utf-8').trim()
  : 'dev';

async function main(): Promise<void> {
  log(`session-intelligence v${VERSION} — hook fired`);

  // 1. Read hook payload from stdin
  const stdin = await readStdin();
  let payload: StopHookPayload;
  try {
    payload = JSON.parse(stdin);
  } catch {
    log('Failed to parse stdin JSON — exiting');
    return;
  }

  if (!payload.transcript_path) {
    log('No transcript_path in payload — exiting');
    return;
  }

  if (!fs.existsSync(payload.transcript_path)) {
    log(`Transcript not found: ${payload.transcript_path} — exiting`);
    return;
  }

  // 2. Load config
  const configPath = path.resolve(__dirname, 'config.json');
  const config = loadConfig(configPath);

  // Resolve paths relative to the hook's directory (the installed .claude/ root)
  const claudeDir = path.resolve(__dirname, '..');
  const skillMdPath = path.join(claudeDir, 'skills', 'session-learning', 'SKILL.md');
  const sessionDir = path.join(claudeDir, 'session-learnings');

  // 3. Phase 1 — local transcript analysis
  log('Phase 1: parsing transcript…');
  const digest = parseTranscriptFile(payload.transcript_path, config);
  log(`Phase 1 done: ${digest.wasteSignals.length} waste signals, ${digest.promptSignals.length} prompt signals`);

  // Skip Phase 2 for very short sessions (< 3 turns)
  if (digest.totalTurns < 3) {
    log('Session too short for analysis (< 3 turns) — skipping');
    return;
  }

  // 4. Phase 2 — Claude API analysis
  log('Phase 2: calling Claude API…');
  let analysis;
  try {
    analysis = await analyzeWithClaude(digest, config);
    log(`Phase 2 done: tag=${analysis.sessionTag}, efficiency=${analysis.scores.efficiency}/10`);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    log(`Phase 2 failed: ${msg} — writing digest-only session file`);
    // Write a minimal session file with just Phase 1 data
    writeDigestOnlyFile(sessionDir, digest, config);
    return;
  }

  // 5. Get current session counter from SKILL.md frontmatter
  const sessionCounter = getSessionCounter(skillMdPath) + 1;

  // 6. Update SKILL.md
  log('Updating SKILL.md…');
  try {
    fs.mkdirSync(path.dirname(skillMdPath), { recursive: true });
    await updateSkillMd(
      skillMdPath,
      analysis.briefLearnings,
      [...analysis.beforeAfterExamples],
      config,
      sessionCounter,
    );
    log('SKILL.md updated');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    log(`SKILL.md update failed: ${msg}`);
  }

  // 7. Write per-session file
  log('Writing session file…');
  const filePath = writeSessionFile(sessionDir, digest, analysis, config);
  log(`Session file written: ${filePath}`);

  log('Done.');
}

// ── Helpers ─────────────────────────────────────────────────────

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    process.stdin.on('data', (chunk) => chunks.push(chunk));
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    // If stdin is already closed or empty, resolve after a short timeout
    setTimeout(() => resolve(Buffer.concat(chunks).toString('utf-8')), 1000);
  });
}

function loadConfig(configPath: string): Config {
  const defaults: Config = {
    schemaVersion: 1,
    sessionRetention: { maxFiles: 30 },
    skillMd: { maxEntries: 15, promotionThreshold: 3, decayAfterSessions: 5 },
    analysis: { contextBloatTokens: 2000, fullReadLineThreshold: 100, multiTurnCollapseMinTurns: 3 },
    api: { model: 'claude-sonnet-4-6-20250514' },
  };

  if (!fs.existsSync(configPath)) return defaults;

  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    return {
      schemaVersion: raw.schemaVersion ?? defaults.schemaVersion,
      sessionRetention: { ...defaults.sessionRetention, ...raw.sessionRetention },
      skillMd: { ...defaults.skillMd, ...raw.skillMd },
      analysis: { ...defaults.analysis, ...raw.analysis },
      api: { ...defaults.api, ...raw.api },
    };
  } catch {
    return defaults;
  }
}

function getSessionCounter(skillMdPath: string): number {
  if (!fs.existsSync(skillMdPath)) return 0;
  const content = fs.readFileSync(skillMdPath, 'utf-8');
  const match = content.match(/totalSessions:\s*(\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

function writeDigestOnlyFile(sessionDir: string, digest: import('./lib/types').TranscriptDigest, config: Config): void {
  const { writeSessionFile: write } = require('./lib/session-writer');
  const fallbackAnalysis: import('./lib/types').SessionAnalysis = {
    briefLearnings: [],
    detailedFindings: [],
    scores: { efficiency: 5, promptClarity: 5, toolUse: 5 },
    sessionTag: 'good-session',
    beforeAfterExamples: [],
  };
  write(sessionDir, digest, fallbackAnalysis, config);
}

function log(msg: string): void {
  process.stderr.write(`[session-intelligence] ${msg}\n`);
}

// ── Run ─────────────────────────────────────────────────────────

main().catch((err) => {
  log(`Fatal error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(0); // Exit 0 — never block Claude Code
});
