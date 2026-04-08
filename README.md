# Session Intelligence for Claude Code

Automatically analyses every Claude Code session at exit. Detects token waste, prompt gaps, and tool misuse. Compounds learnings into a rolling SKILL.md that improves sessions over time.

## Prerequisites

- **Node >= 18** (Claude Code requirement)
- **`ANTHROPIC_API_KEY`** in environment (Claude Code already requires this)
- **Claude Code** installed

## Install

**From a cloned repo:**

```bash
git clone https://github.com/anthropics/session-intelligence-skill.git
cd session-intelligence-skill
bash install.sh
```

**From remote (one-liner):**

```bash
curl -fsSL https://raw.githubusercontent.com/anthropics/session-intelligence-skill/main/install.sh | bash
```

**Verify:** Run any Claude Code session, then check `.claude/session-learnings/` for a new file.

## What it does

| Phase | Where | What |
|-------|-------|------|
| Phase 1 | Local | Parses transcript JSONL. Detects duplicate reads, full reads without offset/limit, Bash-instead-of-tool, error roundtrips, context bloat, clarification loops, multi-turn collapse candidates. |
| Phase 2 | API call | Sends the digest (~500-800 tokens) to Claude. Produces actionable learnings, detailed findings, scores, before/after examples. |
| Output 1 | `.claude/skills/session-learning/SKILL.md` | Rolling promoted learnings. Loaded at every session start. Entries promote (NEW -> OBSERVED -> PROMOTED) and decay automatically. |
| Output 2 | `.claude/session-learnings/YYYY-MM-DD-*.md` | Detailed per-session file. Max 30 retained. |

## Configure

All settings in `.claude/hooks/config.json`. Every key is optional — omit to use defaults.

| Key | Default | Description |
|-----|---------|-------------|
| `sessionRetention.maxFiles` | `30` | Max session files before oldest is pruned |
| `skillMd.maxEntries` | `15` | Max entries in SKILL.md |
| `skillMd.promotionThreshold` | `3` | Sessions seen before learning is promoted |
| `skillMd.decayAfterSessions` | `5` | Sessions without seeing a learning before it decays |
| `analysis.contextBloatTokens` | `2000` | Token threshold for flagging large tool outputs |
| `analysis.fullReadLineThreshold` | `100` | Line count above which a full read (no offset/limit) is flagged |
| `analysis.multiTurnCollapseMinTurns` | `3` | Minimum sequential single-tool turns to flag as collapsible |
| `api.model` | `claude-sonnet-4-6-20250514` | Model for Phase 2 analysis |

## Update

```bash
# 1. Check CHANGELOG.md for [BREAKING] entries since your VERSION
# 2. Back up .claude/hooks/config.json (your customisations)
# 3. Re-run install (install.sh never overwrites existing files)
# 4. To force-update hook code: delete .claude/hooks/*.ts and .claude/hooks/lib/*.ts, then re-run install
```

`config.json`, `SKILL.md`, and `session-learnings/` are never overwritten on update.

## How it works

```
Claude Code session ends
        |
        v
  Stop hook fires → reads transcript JSONL from stdin payload
        |
        v
  Phase 1 (local) → TranscriptDigest (~500-800 tokens)
        |
        v
  Phase 2 (API)   → SessionAnalysis (learnings, scores, examples)
        |
        v
  Update SKILL.md (merge, promote, decay)
        |
        v
  Write session file (.claude/session-learnings/)
```

## File structure (installed)

```
your-project/
└── .claude/
    ├── settings.json              ← Stop hook configured here
    ├── hooks/
    │   ├── session-analyzer.ts    ← entry point
    │   ├── config.json            ← your configuration
    │   └── lib/
    │       ├── types.ts
    │       ├── transcript-parser.ts
    │       ├── claude-analyzer.ts
    │       ├── skill-updater.ts
    │       └── session-writer.ts
    ├── skills/session-learning/
    │   └── SKILL.md               ← rolling learnings (auto-populated)
    └── session-learnings/
        └── *.md                   ← per-session detail files
```
