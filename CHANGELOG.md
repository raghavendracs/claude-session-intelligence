# Changelog

## 1.0.0 — 2026-04-08

Initial release.

- Two-phase analysis: local transcript parsing (Phase 1) + Claude API analysis (Phase 2)
- Waste signal detection: duplicate reads, full reads, error roundtrips, redundant searches, Bash misuse, context bloat
- Prompt signal detection: clarification loops, multi-turn collapse candidates, missing context
- Rolling SKILL.md with promotion levels: NEW -> OBSERVED -> PROMOTED (with decay)
- Per-session detailed markdown files with retention (max 30)
- Zero-dependency runtime (uses native `fetch`, `npx tsx`)
- One-command install via `install.sh`
- Configurable thresholds via `.claude/hooks/config.json`
