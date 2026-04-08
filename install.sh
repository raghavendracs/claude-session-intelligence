#!/usr/bin/env bash
set -euo pipefail

# Session Intelligence for Claude Code — Installer
# Usage: curl -fsSL <raw-url>/install.sh | bash
#   or:  bash install.sh              (from cloned repo)

REPO_BASE="https://raw.githubusercontent.com/anthropics/session-intelligence-skill/main"
VERSION="1.0.0"

# ── Colours ──────────────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'

info()  { printf "${GREEN}[session-intelligence]${NC} %s\n" "$1"; }
warn()  { printf "${YELLOW}[session-intelligence]${NC} %s\n" "$1"; }
fail()  { printf "${RED}[session-intelligence]${NC} %s\n" "$1"; exit 1; }

# ── 1. Check Node ≥ 18 ──────────────────────────────────────────
if ! command -v node &>/dev/null; then
  fail "Node.js not found. Install Node >= 18 first."
fi

NODE_MAJOR=$(node -e "process.stdout.write(String(process.versions.node.split('.')[0]))")
if [ "$NODE_MAJOR" -lt 18 ]; then
  fail "Node >= 18 required (found v${NODE_MAJOR}). Please upgrade."
fi
info "Node v$(node -v | tr -d 'v') detected"

# ── 2. Check ANTHROPIC_API_KEY ───────────────────────────────────
if [ -z "${ANTHROPIC_API_KEY:-}" ]; then
  warn "ANTHROPIC_API_KEY not set in environment."
  warn "The hook needs this at runtime. Set it before using Claude Code."
fi

# ── 3. Determine source — local clone or remote? ────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOCAL_CLAUDE_DIR="${SCRIPT_DIR}/.claude"

if [ -d "$LOCAL_CLAUDE_DIR/hooks/lib" ]; then
  SOURCE="local"
  info "Installing from local clone at ${SCRIPT_DIR}"
else
  SOURCE="remote"
  info "Installing from remote: ${REPO_BASE}"
fi

# ── 4. Create directory structure ────────────────────────────────
TARGET="$(pwd)"
mkdir -p "$TARGET/.claude/hooks/lib"
mkdir -p "$TARGET/.claude/skills/session-learning"
mkdir -p "$TARGET/.claude/session-learnings"

# ── 5. Copy files (cp -n: never overwrite existing) ─────────────
copy_file() {
  local rel_path="$1"
  local dest="$TARGET/$rel_path"

  if [ -f "$dest" ]; then
    # Never overwrite existing files
    return 0
  fi

  if [ "$SOURCE" = "local" ]; then
    cp "${SCRIPT_DIR}/${rel_path}" "$dest"
  else
    curl -fsSL "${REPO_BASE}/${rel_path}" -o "$dest"
  fi
}

HOOK_FILES=(
  ".claude/hooks/session-analyzer.ts"
  ".claude/hooks/config.json"
  ".claude/hooks/lib/types.ts"
  ".claude/hooks/lib/transcript-parser.ts"
  ".claude/hooks/lib/claude-analyzer.ts"
  ".claude/hooks/lib/skill-updater.ts"
  ".claude/hooks/lib/session-writer.ts"
)

for f in "${HOOK_FILES[@]}"; do
  copy_file "$f"
done

# SKILL.md template — only if not already present
copy_file ".claude/skills/session-learning/SKILL.md"

info "Hook files installed"

# ── 6. Merge Stop hook into .claude/settings.json ────────────────
SETTINGS="$TARGET/.claude/settings.json"
HOOK_CMD="npx tsx .claude/hooks/session-analyzer.ts"

if [ ! -f "$SETTINGS" ]; then
  # Create fresh settings.json
  cat > "$SETTINGS" << 'SETTINGS_EOF'
{
  "hooks": {
    "Stop": [
      {
        "matcher": "",
        "hooks": [
          {
            "type": "command",
            "command": "npx tsx .claude/hooks/session-analyzer.ts"
          }
        ]
      }
    ]
  }
}
SETTINGS_EOF
  info "Created .claude/settings.json with Stop hook"
else
  # Check if our hook is already present
  if grep -q "session-analyzer" "$SETTINGS" 2>/dev/null; then
    info "Stop hook already configured in settings.json"
  else
    warn "settings.json exists but does not contain session-analyzer hook."
    warn "Add this to your .claude/settings.json under hooks.Stop:"
    echo ""
    echo '  {'
    echo '    "matcher": "",'
    echo '    "hooks": [{'
    echo '      "type": "command",'
    echo "      \"command\": \"${HOOK_CMD}\""
    echo '    }]'
    echo '  }'
    echo ""
  fi
fi

# ── 7. Copy VERSION for runtime logging ──────────────────────────
if [ "$SOURCE" = "local" ] && [ -f "${SCRIPT_DIR}/VERSION" ]; then
  cp -n "${SCRIPT_DIR}/VERSION" "$TARGET/.claude/hooks/VERSION" 2>/dev/null || true
else
  echo "$VERSION" > "$TARGET/.claude/hooks/VERSION"
fi

# ── 8. Done ──────────────────────────────────────────────────────
info "session-intelligence-skill v${VERSION} installed"
info "Verify: run any Claude Code task, then check .claude/session-learnings/ for output."
