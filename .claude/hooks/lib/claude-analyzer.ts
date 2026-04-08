// Phase 2 — Claude API analysis of the transcript digest

import { TranscriptDigest, SessionAnalysis, BriefLearning, Config } from './types';

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';

export async function analyzeWithClaude(
  digest: TranscriptDigest,
  config: Config,
): Promise<SessionAnalysis> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY not set — cannot run Phase 2 analysis');
  }

  const system = `You are an expert at analysing AI coding agent session efficiency.
You receive a structured digest of a Claude Code session and produce two outputs:
brief actionable learnings for a SKILL.md file, and a detailed per-session analysis.

Rules:
- briefLearnings: 2–4 short, actionable entries. Each must be one sentence a developer can act on immediately.
- detailedFindings: turn-level breakdown with root cause and recommendation.
- scores: efficiency, promptClarity, toolUse — each 0–10.
- sessionTag: one of token-waste | prompt-vague | good-session | tool-misuse | context-gap
- beforeAfterExamples: concrete before/after prompt or tool-use examples drawn from the digest.

Always respond with ONLY valid JSON matching the SessionAnalysis schema. No markdown, no commentary.`;

  const user = `Analyse this Claude Code session digest and produce a SessionAnalysis:

${JSON.stringify(digest, null, 2)}

Required JSON schema:
{
  "briefLearnings": [{ "text": string, "category": "token-waste"|"prompt"|"tool-use"|"architecture", "severity": "low"|"medium"|"high", "sessionCount": 1, "promotionLevel": "new", "lastSeen": "YYYY-MM-DD" }],
  "detailedFindings": [{ "title": string, "severity": "low"|"medium"|"high", "turns": number[], "description": string, "recommendation": string }],
  "scores": { "efficiency": number, "promptClarity": number, "toolUse": number },
  "sessionTag": "token-waste"|"prompt-vague"|"good-session"|"tool-misuse"|"context-gap",
  "beforeAfterExamples": [{ "context": string, "before": string, "after": string }]
}`;

  const body = {
    model: config.api.model,
    max_tokens: 4096,
    system,
    messages: [{ role: 'user', content: user }],
  };

  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': API_VERSION,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Anthropic API error ${res.status}: ${errText}`);
  }

  const data = (await res.json()) as {
    content: { type: string; text?: string }[];
  };

  const textBlock = data.content.find((b) => b.type === 'text');
  if (!textBlock?.text) throw new Error('No text response from Anthropic API');

  const analysis: SessionAnalysis = JSON.parse(textBlock.text);

  // Set lastSeen to today on all learnings
  const today = new Date().toISOString().slice(0, 10);
  for (const l of analysis.briefLearnings) {
    l.lastSeen = today;
    l.sessionCount = 1;
    l.promotionLevel = 'new';
  }

  return analysis;
}

// ── Semantic similarity check (used by skill-updater) ───────────

export async function checkSimilarity(
  pairs: { a: string; b: string }[],
  config: Config,
): Promise<boolean[]> {
  if (pairs.length === 0) return [];

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return pairs.map(() => false);

  const prompt = `For each pair below, reply with ONLY a JSON array of booleans.
true = the two learnings describe the same actionable insight (even if worded differently).
false = they are meaningfully different learnings.

Pairs:
${pairs.map((p, i) => `${i + 1}. A: "${p.a}"\n   B: "${p.b}"`).join('\n')}

Reply with ONLY a JSON array like [true, false, true]. No other text.`;

  const body = {
    model: config.api.model,
    max_tokens: 256,
    messages: [{ role: 'user', content: prompt }],
  };

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': API_VERSION,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) return pairs.map(() => false);

    const data = (await res.json()) as {
      content: { type: string; text?: string }[];
    };

    const text = data.content.find((b) => b.type === 'text')?.text ?? '[]';
    const results: boolean[] = JSON.parse(text);
    return results.length === pairs.length ? results : pairs.map(() => false);
  } catch {
    return pairs.map(() => false);
  }
}
