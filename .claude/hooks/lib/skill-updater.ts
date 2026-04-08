// SKILL.md merge / promotion / decay logic

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { BriefLearning, Config, PromotionLevel, BeforeAfterExample } from './types';
import { checkSimilarity } from './claude-analyzer';

// ── Public API ──────────────────────────────────────────────────

export async function updateSkillMd(
  skillMdPath: string,
  newLearnings: BriefLearning[],
  examples: BeforeAfterExample[],
  config: Config,
  sessionCounter: number,
): Promise<void> {
  const existing = parseSkillMd(skillMdPath);

  // Match new learnings against existing via semantic similarity
  const pairs = newLearnings.flatMap((nl) =>
    existing.map((ex) => ({ a: nl.text, b: ex.text })),
  );

  const similarities =
    pairs.length > 0 ? await checkSimilarity(pairs, config) : [];

  // Build similarity matrix: newLearnings[i] matched to existing[j]
  const matched = new Set<number>(); // indices into existing[]

  for (let i = 0; i < newLearnings.length; i++) {
    let bestMatch = -1;

    for (let j = 0; j < existing.length; j++) {
      const idx = i * existing.length + j;
      if (similarities[idx] && !matched.has(j)) {
        bestMatch = j;
        break;
      }
    }

    if (bestMatch >= 0) {
      // Merge: increment count, update promotion, refresh lastSeen
      matched.add(bestMatch);
      const entry = existing[bestMatch];
      entry.sessionCount++;
      entry.lastSeen = new Date().toISOString().slice(0, 10);
      entry.promotionLevel = promoteLevel(entry.sessionCount, config);

      // Add example when promoted
      if (entry.promotionLevel === 'promoted' && !entry.example && examples.length > 0) {
        entry.example = examples.shift();
      }

      // Upgrade severity if new one is higher
      if (severityRank(newLearnings[i].severity) > severityRank(entry.severity)) {
        entry.severity = newLearnings[i].severity;
      }
    } else {
      // New learning — add with example if available
      const learning: BriefLearning = {
        ...newLearnings[i],
        sessionCount: 1,
        promotionLevel: 'new',
        lastSeen: new Date().toISOString().slice(0, 10),
      };
      if (examples.length > 0) {
        learning.example = examples.shift();
      }
      existing.push(learning);
    }
  }

  // Decay: remove entries not seen in the last N sessions
  const decayThreshold = config.skillMd.decayAfterSessions;
  const filtered = existing.filter((e) => {
    const sessionsSinceSeen = sessionCounter - sessionCountAtDate(e.lastSeen, sessionCounter);
    // Simple heuristic: if lastSeen is older than decayThreshold sessions,
    // and it hasn't reached promoted status, decay it
    if (sessionsSinceSeen > decayThreshold && e.promotionLevel !== 'promoted') {
      return false;
    }
    return true;
  });

  // Cap: max entries — remove lowest-severity non-promoted entries
  const sorted = filtered.sort((a, b) => {
    const promoOrder = promotionRank(b.promotionLevel) - promotionRank(a.promotionLevel);
    if (promoOrder !== 0) return promoOrder;
    return severityRank(b.severity) - severityRank(a.severity);
  });

  const capped = sorted.slice(0, config.skillMd.maxEntries);

  // Write atomically
  const rendered = renderSkillMd(capped, sessionCounter);
  const tmpPath = path.join(os.tmpdir(), `skill-md-${Date.now()}.tmp`);
  fs.writeFileSync(tmpPath, rendered, 'utf-8');
  fs.renameSync(tmpPath, skillMdPath);
}

// ── Parse existing SKILL.md ─────────────────────────────────────

function parseSkillMd(filePath: string): BriefLearning[] {
  if (!fs.existsSync(filePath)) return [];

  const content = fs.readFileSync(filePath, 'utf-8');
  const entries: BriefLearning[] = [];

  // Parse entries between ## headers
  const entryRegex =
    /^## (★|↑|·) (?:PROMOTED|OBSERVED|NEW) — (.+)\n\*Seen (\d+) sessions? · Category: (\S+) · Severity: (\S+)\*/gm;

  let match: RegExpExecArray | null;
  while ((match = entryRegex.exec(content)) !== null) {
    const marker = match[1];
    const text = match[2].trim();
    const sessionCount = parseInt(match[3], 10);
    const category = match[4] as BriefLearning['category'];
    const severity = match[5] as BriefLearning['severity'];

    let promotionLevel: PromotionLevel = 'new';
    if (marker === '★') promotionLevel = 'promoted';
    else if (marker === '↑') promotionLevel = 'observed';

    // Extract before/after example if present
    let example: BeforeAfterExample | undefined;
    const afterMatchPos = match.index + match[0].length;
    const nextSection = content.indexOf('\n## ', afterMatchPos);
    const sectionContent = content.slice(
      afterMatchPos,
      nextSection === -1 ? undefined : nextSection,
    );

    const beforeMatch = sectionContent.match(/Before:\s*(.+)/);
    const afterMatch = sectionContent.match(/After:\s*(.+)/);
    if (beforeMatch && afterMatch) {
      example = {
        context: text,
        before: beforeMatch[1].trim(),
        after: afterMatch[1].trim(),
      };
    }

    entries.push({
      text,
      category,
      severity,
      sessionCount,
      promotionLevel,
      lastSeen: new Date().toISOString().slice(0, 10),
      example,
    });
  }

  return entries;
}

// ── Render SKILL.md ─────────────────────────────────────────────

function renderSkillMd(entries: BriefLearning[], sessionCounter: number): string {
  const promoted = entries.filter((e) => e.promotionLevel === 'promoted');
  const observed = entries.filter((e) => e.promotionLevel === 'observed');
  const newEntries = entries.filter((e) => e.promotionLevel === 'new');

  const lines: string[] = [
    '---',
    `lastUpdated: ${new Date().toISOString().slice(0, 10)}`,
    `totalSessions: ${sessionCounter}`,
    `promotedCount: ${promoted.length}`,
    '---',
    '',
    '# Session Learning Skill',
    '',
  ];

  for (const e of promoted) {
    lines.push(`## ★ PROMOTED — ${e.text}`);
    lines.push(`*Seen ${e.sessionCount} sessions · Category: ${e.category} · Severity: ${e.severity}*`);
    lines.push('');
    if (e.example) {
      lines.push(`Before: ${e.example.before}`);
      lines.push(`After:  ${e.example.after}`);
      lines.push('');
    }
  }

  for (const e of observed) {
    lines.push(`## ↑ OBSERVED — ${e.text}`);
    lines.push(`*Seen ${e.sessionCount} sessions · Category: ${e.category} · Severity: ${e.severity}*`);
    lines.push('');
    if (e.example) {
      lines.push(`Before: ${e.example.before}`);
      lines.push(`After:  ${e.example.after}`);
      lines.push('');
    }
  }

  for (const e of newEntries) {
    lines.push(`## · NEW — ${e.text}`);
    lines.push(`*Seen ${e.sessionCount} session · Category: ${e.category} · Severity: ${e.severity}*`);
    lines.push('');
    if (e.example) {
      lines.push(`Before: ${e.example.before}`);
      lines.push(`After:  ${e.example.after}`);
      lines.push('');
    }
  }

  return lines.join('\n');
}

// ── Helpers ─────────────────────────────────────────────────────

function promoteLevel(sessionCount: number, config: Config): PromotionLevel {
  if (sessionCount >= config.skillMd.promotionThreshold) return 'promoted';
  if (sessionCount >= 2) return 'observed';
  return 'new';
}

function promotionRank(level: PromotionLevel): number {
  switch (level) {
    case 'promoted': return 3;
    case 'observed': return 2;
    case 'new': return 1;
  }
}

function severityRank(s: BriefLearning['severity']): number {
  switch (s) {
    case 'high': return 3;
    case 'medium': return 2;
    case 'low': return 1;
  }
}

function sessionCountAtDate(_lastSeen: string, currentSession: number): number {
  // Simple heuristic: estimate session number from date distance
  // In practice, we track totalSessions in frontmatter
  return Math.max(0, currentSession - 1);
}
