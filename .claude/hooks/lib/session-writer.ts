// Per-session file writer + retention manager

import * as fs from 'fs';
import * as path from 'path';
import { TranscriptDigest, SessionAnalysis, SessionFile, Config } from './types';

// ── Public API ──────────────────────────────────────────────────

export function writeSessionFile(
  outputDir: string,
  digest: TranscriptDigest,
  analysis: SessionAnalysis,
  config: Config,
): string {
  fs.mkdirSync(outputDir, { recursive: true });

  // Enforce retention — prune oldest before writing
  pruneOldFiles(outputDir, config.sessionRetention.maxFiles - 1);

  const date = new Date().toISOString().slice(0, 10);
  const shortId = digest.sessionId.slice(0, 7);
  const filename = `${date}-${shortId}.md`;
  const filePath = path.join(outputDir, filename);

  const sessionFile: SessionFile = {
    date,
    sessionId: digest.sessionId,
    sessionType: digest.sessionType,
    tag: analysis.sessionTag,
    scores: analysis.scores,
    duration: digest.duration,
    totalTurns: digest.totalTurns,
    errorRate: digest.errorRate,
    digest,
    analysis,
  };

  const md = renderSessionMarkdown(sessionFile);
  fs.writeFileSync(filePath, md, 'utf-8');

  return filePath;
}

// ── Retention ───────────────────────────────────────────────────

function pruneOldFiles(dir: string, maxKeep: number): void {
  if (!fs.existsSync(dir)) return;

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort(); // lexicographic = chronological for YYYY-MM-DD prefix

  while (files.length > maxKeep) {
    const oldest = files.shift()!;
    fs.unlinkSync(path.join(dir, oldest));
  }
}

// ── Markdown renderer ───────────────────────────────────────────

function renderSessionMarkdown(sf: SessionFile): string {
  const { digest: d, analysis: a } = sf;

  const lines: string[] = [
    '---',
    `date: ${sf.date}`,
    `sessionId: ${sf.sessionId}`,
    `sessionType: ${sf.sessionType}`,
    `tag: ${sf.tag}`,
    'scores:',
    `  efficiency: ${sf.scores.efficiency}`,
    `  promptClarity: ${sf.scores.promptClarity}`,
    `  toolUse: ${sf.scores.toolUse}`,
    `duration: ${sf.duration}s`,
    `totalTurns: ${sf.totalTurns}`,
    `errorRate: ${sf.errorRate}`,
    '---',
    '',
    `# Session: ${titleCase(sf.sessionType)} — ${sf.tag}`,
    `*${sf.date} · ${sf.duration}s · ${sf.totalTurns} turns · Efficiency: ${sf.scores.efficiency}/10*`,
    '',
    '## Summary',
    d.summary,
    '',
  ];

  // Key findings
  if (a.detailedFindings.length > 0) {
    lines.push('## Key Findings');
    lines.push('');

    for (let i = 0; i < a.detailedFindings.length; i++) {
      const f = a.detailedFindings[i];
      lines.push(`### Finding ${i + 1} — ${f.title} (${capitalize(f.severity)} Severity)`);
      lines.push(`- Turns: ${f.turns.join(', ')}`);
      lines.push(`- ${f.description}`);
      lines.push(`- **Recommendation:** ${f.recommendation}`);
      lines.push('');
    }
  }

  // Before/after examples
  if (a.beforeAfterExamples.length > 0) {
    lines.push('## Before / After Examples');
    lines.push('');

    for (const ex of a.beforeAfterExamples) {
      lines.push(`**Context:** ${ex.context}`);
      lines.push(`**Before:** ${ex.before}`);
      lines.push(`**After:**  ${ex.after}`);
      lines.push('');
    }
  }

  // Scores table
  lines.push('## Scores');
  lines.push('| Dimension | Score | Note |');
  lines.push('|---|---|---|');
  lines.push(
    `| Token Efficiency | ${a.scores.efficiency}/10 | ${wasteNote(d)} |`,
  );
  lines.push(
    `| Prompt Clarity | ${a.scores.promptClarity}/10 | ${promptNote(d)} |`,
  );
  lines.push(
    `| Tool Use | ${a.scores.toolUse}/10 | ${toolNote(d)} |`,
  );
  lines.push('');

  // Top files
  if (d.topFiles.length > 0) {
    lines.push('## Files Touched');
    for (const f of d.topFiles) {
      lines.push(`- ${f}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

// ── Helpers ─────────────────────────────────────────────────────

function wasteNote(d: TranscriptDigest): string {
  const cost = d.wasteSignals.reduce((s, w) => s + w.estimatedTokenCost, 0);
  if (cost === 0) return 'No waste detected';
  return `~${cost} tokens wasted across ${d.wasteSignals.length} signals`;
}

function promptNote(d: TranscriptDigest): string {
  if (d.promptSignals.length === 0) return 'Clear prompts';
  return `${d.promptSignals.length} improvement opportunities`;
}

function toolNote(d: TranscriptDigest): string {
  const misuses = d.wasteSignals.filter((w) => w.type === 'bash-vs-tool');
  if (misuses.length === 0) return 'Good tool selection';
  return `${misuses.length} cases of Bash used instead of dedicated tool`;
}

function titleCase(s: string): string {
  return s.replace(/(^|\s|-)\w/g, (c) => c.toUpperCase());
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
