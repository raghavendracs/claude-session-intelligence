# cc-share

A tiny CLI to export and share Claude Code sessions with teammates.

## Install

```bash
npm install -g cc-share
```

Or run directly without installing:

```bash
npx cc-share list
```

## Commands

### `cc-share list`
Show your recent Claude Code sessions.

```
  Recent Claude Code sessions
  /Users/you/.claude/projects

   1. 07 Apr 09:15  ~/my-project     10 events   The auth middleware is not passing the user object…
   2. 06 Apr 17:42  ~/api-service     8 events   Refactor the rate limiter to use Redis instead of…
```

---

### `cc-share preview [session-id]`
Print a quick summary of a session in the terminal. Omit the ID to pick interactively.

```bash
cc-share preview          # interactive picker
cc-share preview abc123   # by ID prefix
```

---

### `cc-share export [session-id]`
Export a session to a Markdown file — ready to paste into Notion, Slack, a PR, or email.

```bash
cc-share export                        # interactive picker
cc-share export abc123                 # by ID prefix
cc-share export abc123 -o session.md   # custom output path
```

The Markdown file includes:
- Every user message and Claude response
- Tool calls (file reads/writes, bash commands) with icons
- Collapsible tool output blocks
- Timestamp, project path, and stats

---

### `cc-share gist [session-id]`
Publish a session directly to a **GitHub Gist** and get a shareable link. Requires the [GitHub CLI](https://cli.github.com) (`gh`) to be installed and authenticated.

```bash
cc-share gist             # interactive picker → creates a secret gist
cc-share gist abc123      # by ID prefix
cc-share gist --public    # make it publicly discoverable
```

Output:
```
  ✔ Published!

  Gist URL:  https://gist.github.com/yourname/abc123def456

  Send this link to your teammate. They can read it directly on GitHub.
```

---

## How sessions are stored

Claude Code saves every session as a `.jsonl` file in:

```
~/.claude/projects/<project-name>/<session-id>.jsonl
```

`cc-share` reads these files directly — no Claude account or API key needed.

## Requirements

- Node.js 18+
- Claude Code (for sessions to exist)
- `gh` CLI (only for the `gist` command)
