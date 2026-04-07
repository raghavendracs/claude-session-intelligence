# cc-share Platform Design

**Date:** 2026-04-07
**Status:** Approved

## Overview

An open-source platform for sharing and collaborating on coding agent sessions. The differentiator over existing tools (e.g., traces.com) is thread-based discussions on sessions and an open-source core.

**Target audience:** Developers, AI educators/learners, open-source community — general purpose from day one.

**Core UX:** An auto-sync daemon watches `~/.claude/projects/` and automatically uploads sessions to the web platform. Users collaborate via thread-based comments on sessions.

## Architecture

**Approach:** Monolith — single Next.js app with tRPC API routes and MongoDB. The daemon is a separate package in the same repo.

**Stack:**
- Next.js (pages + tRPC API)
- MongoDB with Mongoose ODM
- tRPC for type-safe APIs
- Zod for validation
- Magic link auth (email-based, JWT sessions)
- Node.js daemon for auto-sync

**Repo structure:**
```
code-traces/
├── apps/
│   ├── web/          # Next.js (pages + tRPC API)
│   └── daemon/       # File watcher + uploader
├── packages/
│   ├── database/     # Mongoose models
│   ├── services/     # Business logic
│   └── trpc/         # Shared router definitions
├── docker-compose.yml
├── .env.example
└── package.json      # pnpm workspaces root
```

Follows Auron-style layered architecture: Database Model -> Service -> tRPC Route -> Frontend Hook.

---

## Data Models

### User
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| email | String | yes | Unique email address |
| name | String | no | Display name |
| avatarUrl | String | no | Profile image URL |
| magicLinkToken | String | no | Current magic link token |
| magicLinkExpiresAt | Date | no | Token expiry |
| timestamps | auto | yes | createdAt, updatedAt |

**Indexes:** `email` (unique)

### Session
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| title | String | yes | Extracted from first user message |
| agentType | String | yes | `claude-code`, `cursor`, `codex`, `gemini-cli`, `other` |
| projectPath | String | no | Original project directory |
| eventCount | Number | yes | Number of parsed events |
| events | Array | yes | Parsed events (user, assistant, tool_call, tool_result) |
| uploadedBy | ObjectId (User) | yes | Who uploaded this session |
| visibility | String | yes | `public`, `private`, `unlisted` |
| checksum | String | yes | SHA256 of raw `.jsonl` for dedup |
| rawSize | Number | no | Byte size of original file |
| teamId | ObjectId (Team) | no | Optional team association |
| timestamps | auto | yes | createdAt, updatedAt |

**Indexes:** `uploadedBy`, `checksum` (unique), `visibility + createdAt`, `teamId`

### Comment
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| sessionId | ObjectId (Session) | yes | The session being commented on |
| authorId | ObjectId (User) | yes | Comment author |
| body | String | yes | Markdown text |
| parentId | ObjectId (Comment) | no | For nested replies (1 level max) |
| isDeleted | Boolean | no | Soft delete flag |
| timestamps | auto | yes | createdAt, updatedAt |

**Indexes:** `sessionId + createdAt`, `parentId`

### Team
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| name | String | yes | Team display name |
| slug | String | yes | URL-safe identifier |
| createdBy | ObjectId (User) | yes | Team creator |
| timestamps | auto | yes | createdAt, updatedAt |

**Indexes:** `slug` (unique)

### TeamMember
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| teamId | ObjectId (Team) | yes | Team reference |
| userId | ObjectId (User) | yes | User reference |
| role | String | yes | `owner`, `admin`, `member` |
| timestamps | auto | yes | createdAt, updatedAt |

**Indexes:** `teamId + userId` (unique), `userId`

---

## API Layer (tRPC Routes)

### Auth
| Procedure | Type | Auth | Description |
|-----------|------|------|-------------|
| `auth.sendMagicLink` | mutation | no | Takes email, sends magic link |
| `auth.verifyMagicLink` | mutation | no | Takes token, returns JWT + user |
| `auth.me` | query | yes | Returns current user from JWT |

### Sessions
| Procedure | Type | Auth | Description |
|-----------|------|------|-------------|
| `session.upload` | mutation | yes | Accepts parsed session + metadata, dedupes via checksum |
| `session.list` | query | yes | Paginated, filterable by agent type, visibility, user |
| `session.getById` | query | no* | Returns full session with events (*public/unlisted without auth) |
| `session.update` | mutation | yes | Update title/visibility |
| `session.delete` | mutation | yes | Soft delete |

### Comments
| Procedure | Type | Auth | Description |
|-----------|------|------|-------------|
| `comment.create` | mutation | yes | Body + sessionId + optional parentId |
| `comment.list` | query | no* | All comments for a session, threaded (*matches session visibility) |
| `comment.update` | mutation | yes | Edit body (author only) |
| `comment.delete` | mutation | yes | Soft delete (author only) |

### Teams
| Procedure | Type | Auth | Description |
|-----------|------|------|-------------|
| `team.create` | mutation | yes | Create a new team |
| `team.list` | query | yes | Teams the user belongs to |
| `team.addMember` | mutation | yes | Invite by email (admin/owner) |
| `team.removeMember` | mutation | yes | Remove member (admin/owner) |
| `team.updateRole` | mutation | yes | Change member role (owner only) |

### Discover
| Procedure | Type | Auth | Description |
|-----------|------|------|-------------|
| `discover.recent` | query | no | Paginated public sessions, ordered by recency |
| `discover.search` | query | no | Full-text search across session titles and content |

---

## Auto-Sync Daemon

### CLI Commands
| Command | Description |
|---------|-------------|
| `cc-share login` | Opens browser for magic link auth, stores JWT in `~/.cc-share/config.json` |
| `cc-share sync start` | Starts background Node.js watcher process |
| `cc-share sync stop` | Kills the background process |
| `cc-share sync status` | Shows if running, last sync time, queued files |
| `cc-share sync install` | Registers as launchd (macOS) / systemd (Linux) for auto-start |
| `cc-share sync uninstall` | Removes the system service |
| `cc-share sync pause` | Temporarily pause syncing |
| `cc-share sync resume` | Resume syncing |
| `cc-share config set <key> <value>` | Set config (e.g., `server`, `visibility`) |

### Watcher Behavior
1. Uses `fs.watch` on `~/.claude/projects/` recursively
2. On new/modified `.jsonl` file:
   - Compute SHA256 checksum
   - Check against server (dedup)
   - Upload if new or changed
3. Debounce: 5 seconds after last change before uploading
4. Stability check: skip files whose size changes within 2 seconds (still being written)
5. Default visibility for new uploads: configurable in `~/.cc-share/config.json`
6. Ignore patterns: skip certain project directories via config

### Local Files
| Path | Purpose |
|------|---------|
| `~/.cc-share/config.json` | JWT, server URL, default visibility, ignore patterns |
| `~/.cc-share/daemon.pid` | PID of running daemon process |
| `~/.cc-share/sync.log` | Sync activity log |

---

## Session Parser

### Architecture
- Abstract `SessionParser` interface: `parse(filePath) -> ParsedSession`
- `ClaudeCodeParser` — refactored from existing `parser.js`
- Pluggable: new agent parsers implement the interface and register in a parser registry

### Normalized Event Format
```typescript
interface ParsedEvent {
  type: 'user' | 'assistant' | 'tool_call' | 'tool_result'
  text?: string
  tools?: { name: string; input: Record<string, unknown> }[]
  outputs?: string[]
  timestamp?: Date
}

interface ParsedSession {
  title: string
  agentType: string
  events: ParsedEvent[]
  projectPath?: string
  rawSize: number
  checksum: string
}
```

### Agent Detection
The daemon detects agent type from file location and format:
- `~/.claude/projects/` -> `claude-code`
- Other locations/formats -> future parsers

### Upload Payload
The daemon sends the parsed session (not raw `.jsonl`) to the server, plus checksum, agentType, projectPath, and rawSize.

---

## Web UI

### Visual Direction
Traces.com-inspired: clean, minimal, dark/light mode, developer-friendly.
- Inter (body), Berkeley Mono (code)
- Dark/light theme toggle
- Color-coded agent badges
- Dot grid background on hero
- Card-based layouts with subtle borders

### Pages

**Landing (`/`)**
- Hero: headline, subheadline, CTA buttons (Get Started, Browse Traces)
- How it works: 3-step grid (Install, Auto-sync, Collaborate)
- Recent public traces feed (table)
- Pricing: free core + enterprise

**Discover (`/discover`)**
- Paginated table: timestamp, agent type, project, event count, title
- Filter bar: agent type, date range, search
- Color-coded agent badges

**Session Detail (`/s/:id`)**
- Header: title, agent badge, project path, uploader, timestamp, visibility
- Conversation view:
  - User messages: highlighted blocks
  - Assistant messages: text + collapsible tool call blocks (icon + name + input summary)
  - Tool results: collapsed by default, expandable
- Discussion thread (below or right sidebar):
  - Comments in chronological order
  - Nested replies (1 level deep max)
  - Markdown support in comment body
  - "Add a comment" input at bottom
- Share button (copies URL), Download button (export as markdown)

**Dashboard (`/dashboard`)**
- User's sessions table: title, agent, date, visibility, event count
- Quick stats: total sessions, total events, most used agent
- Upload button: drag-and-drop `.jsonl` for manual upload

**Team (`/team/:slug`)**
- Members list with roles
- Team sessions (from all members)
- Invite member by email
- Team settings

**Settings (`/settings`)**
- Profile: name, email, avatar
- Default visibility preference
- Daemon connection status
- Delete account

**Auth**
- `/login` — email input, sends magic link
- `/verify` — validates token, redirects to dashboard

---

## Self-Hosting & Deployment

### Docker Compose
```yaml
services:
  web:
    build: ./apps/web
    ports: ["3000:3000"]
    env_file: .env
    depends_on: [mongo]
  mongo:
    image: mongo:7
    volumes: [mongo-data:/data/db]
volumes:
  mongo-data:
```

### Environment Variables
| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | MongoDB connection string |
| `JWT_SECRET` | Secret for signing JWTs |
| `MAGIC_LINK_SECRET` | Secret for magic link tokens |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Email provider for magic links |
| `BASE_URL` | Public URL of the instance |
| `PORT` | Server port (default 3000) |

### CLI Server Config
`cc-share config set server https://your-instance.com` — point at self-hosted or official hosted instance. Defaults to official hosted instance.

### Hosted Version
Same codebase deployed to cloud (Railway, Fly.io, VPS). No feature gating between self-hosted and hosted.

---

## v1 Scope

**In scope:**
- Auto-sync daemon (Claude Code only)
- Session upload, list, view, delete
- Thread-based comments on sessions
- Public/private/unlisted visibility
- Magic link auth
- Discover feed with search
- Teams (create, invite, shared sessions)
- Dark/light mode
- Docker Compose self-hosting
- Manual `.jsonl` upload via browser

**Out of scope (future):**
- Additional agent parsers (Cursor, Codex, Gemini CLI)
- Session download & continue in another agent
- Real-time collaboration (live commenting)
- Analytics dashboards (usage stats, token costs)
- GitHub Actions / VS Code extension integrations
- Redis (rate limiting, caching)
- Webhooks / API keys for programmatic access
