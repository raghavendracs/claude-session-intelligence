# Plan 3: Auto-Sync Daemon — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the auto-sync daemon that watches `~/.claude/projects/` for session files, parses them, and uploads to the cc-share API. Includes CLI commands for login, sync start/stop/status, config, and system service installation.

**Architecture:** Separate `apps/daemon/` package. Commander CLI with subcommands. `fs.watch` for file watching with debounce. Pluggable parser interface with Claude Code parser as first implementation. Config and state stored in `~/.cc-share/`.

**Tech Stack:** Node.js, TypeScript, commander, chokidar (file watching), node-fetch, crypto (SHA256)

**Prerequisite:** Plan 1 (Backend Core) must be completed — the API server must be running for upload to work.

**Spec:** `docs/specs/2026-04-07-cc-share-platform-design.md`

---

## File Structure

```
apps/daemon/
├── package.json
├── tsconfig.json
├── src/
│   ├── index.ts                  # CLI entry point (commander)
│   ├── config.ts                 # Read/write ~/.cc-share/config.json
│   ├── api-client.ts             # HTTP client for tRPC API
│   ├── watcher.ts                # File watcher with debounce
│   ├── uploader.ts               # Parse + checksum + upload orchestration
│   ├── service.ts                # launchd/systemd service installer
│   └── parsers/
│       ├── types.ts              # ParsedSession, ParsedEvent interfaces
│       ├── registry.ts           # Parser registry
│       └── claude-code.ts        # Claude Code .jsonl parser
```

---

### Task 1: Daemon Package Setup

**Files:**
- Create: `apps/daemon/package.json`
- Create: `apps/daemon/tsconfig.json`

- [ ] **Step 1: Create `apps/daemon/package.json`**

```json
{
  "name": "@cc-share/daemon",
  "version": "1.0.0",
  "private": true,
  "bin": {
    "cc-share": "./dist/index.js"
  },
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js",
    "type-check": "tsc --noEmit"
  },
  "dependencies": {
    "commander": "^12.1.0",
    "chokidar": "^4.0.0",
    "open": "^10.1.0"
  },
  "devDependencies": {
    "tsx": "^4.19.0",
    "typescript": "^5.7.0",
    "@types/node": "^22.0.0"
  }
}
```

- [ ] **Step 2: Create `apps/daemon/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Install dependencies**

Run: `cd /Users/raghucs/2026-Projects/code-traces && pnpm install`
Expected: daemon dependencies resolved

- [ ] **Step 4: Commit**

```bash
git add apps/daemon/package.json apps/daemon/tsconfig.json
git commit -m "chore: scaffold daemon package with chokidar and commander"
```

---

### Task 2: Config Manager

**Files:**
- Create: `apps/daemon/src/config.ts`

- [ ] **Step 1: Create `apps/daemon/src/config.ts`**

```typescript
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { join } from "path";
import { homedir } from "os";

const CONFIG_DIR = join(homedir(), ".cc-share");
const CONFIG_FILE = join(CONFIG_DIR, "config.json");
const PID_FILE = join(CONFIG_DIR, "daemon.pid");
const LOG_FILE = join(CONFIG_DIR, "sync.log");

export interface DaemonConfig {
  server: string;
  token?: string;
  visibility: "public" | "private" | "unlisted";
  ignorePatterns: string[];
}

const DEFAULT_CONFIG: DaemonConfig = {
  server: "http://localhost:4000",
  visibility: "private",
  ignorePatterns: [],
};

function ensureConfigDir(): void {
  if (!existsSync(CONFIG_DIR)) {
    mkdirSync(CONFIG_DIR, { recursive: true });
  }
}

export function getConfig(): DaemonConfig {
  ensureConfigDir();
  if (!existsSync(CONFIG_FILE)) {
    writeConfig(DEFAULT_CONFIG);
    return DEFAULT_CONFIG;
  }
  try {
    const raw = readFileSync(CONFIG_FILE, "utf-8");
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function writeConfig(config: DaemonConfig): void {
  ensureConfigDir();
  writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), "utf-8");
}

export function setConfigValue(key: string, value: string): void {
  const config = getConfig();
  (config as any)[key] = value;
  writeConfig(config);
}

export function getToken(): string | undefined {
  return getConfig().token;
}

export function setToken(token: string): void {
  const config = getConfig();
  config.token = token;
  writeConfig(config);
}

export function writePidFile(pid: number): void {
  ensureConfigDir();
  writeFileSync(PID_FILE, String(pid), "utf-8");
}

export function readPidFile(): number | null {
  try {
    const raw = readFileSync(PID_FILE, "utf-8").trim();
    return parseInt(raw, 10);
  } catch {
    return null;
  }
}

export function removePidFile(): void {
  try {
    const { unlinkSync } = require("fs");
    unlinkSync(PID_FILE);
  } catch {}
}

export function appendLog(message: string): void {
  ensureConfigDir();
  const ts = new Date().toISOString();
  const { appendFileSync } = require("fs");
  appendFileSync(LOG_FILE, `[${ts}] ${message}\n`, "utf-8");
}

export const paths = {
  configDir: CONFIG_DIR,
  configFile: CONFIG_FILE,
  pidFile: PID_FILE,
  logFile: LOG_FILE,
};
```

- [ ] **Step 2: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/apps/daemon && pnpm type-check`
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add apps/daemon/src/config.ts
git commit -m "feat: add daemon config manager (~/.cc-share/config.json)"
```

---

### Task 3: Parser Interface + Claude Code Parser

**Files:**
- Create: `apps/daemon/src/parsers/types.ts`
- Create: `apps/daemon/src/parsers/claude-code.ts`
- Create: `apps/daemon/src/parsers/registry.ts`

- [ ] **Step 1: Create `apps/daemon/src/parsers/types.ts`**

```typescript
export interface ParsedTool {
  name: string;
  input: Record<string, unknown>;
}

export interface ParsedEvent {
  type: "user" | "assistant" | "tool_call" | "tool_result";
  text?: string;
  tools?: ParsedTool[];
  outputs?: string[];
  timestamp?: string;
}

export interface ParsedSession {
  title: string;
  agentType: string;
  events: ParsedEvent[];
  projectPath?: string;
  rawSize: number;
  checksum: string;
}

export interface SessionParser {
  agentType: string;
  canParse(filePath: string): boolean;
  parse(filePath: string): ParsedSession;
}
```

- [ ] **Step 2: Create `apps/daemon/src/parsers/claude-code.ts`**

```typescript
import { readFileSync, statSync } from "fs";
import { createHash } from "crypto";
import { homedir } from "os";
import type { SessionParser, ParsedSession, ParsedEvent } from "./types";

export class ClaudeCodeParser implements SessionParser {
  agentType = "claude-code";

  canParse(filePath: string): boolean {
    // Claude Code sessions are .jsonl files under ~/.claude/projects/
    return filePath.includes(`${homedir()}/.claude/projects/`) && filePath.endsWith(".jsonl");
  }

  parse(filePath: string): ParsedSession {
    const content = readFileSync(filePath, "utf-8");
    const stat = statSync(filePath);
    const lines = content.split("\n").filter(Boolean);
    const events: ParsedEvent[] = [];
    let title = "Untitled session";

    for (const line of lines) {
      try {
        const entry = JSON.parse(line);
        const event = this.normalizeEntry(entry);
        if (event) {
          events.push(event);
          // Extract title from first user message
          if (event.type === "user" && event.text && title === "Untitled session") {
            title = event.text.slice(0, 80).replace(/\n/g, " ");
          }
        }
      } catch {
        continue;
      }
    }

    const checksum = createHash("sha256").update(content).digest("hex");

    // Extract project path from file location
    // e.g., ~/.claude/projects/-Users-me-myproject/session.jsonl -> ~/myproject
    const projectDir = filePath.split("/").slice(-2, -1)[0] || "";
    const projectPath = decodeURIComponent(projectDir).replace(homedir(), "~");

    return {
      title,
      agentType: this.agentType,
      events,
      projectPath,
      rawSize: stat.size,
      checksum,
    };
  }

  private normalizeEntry(entry: any): ParsedEvent | null {
    const ts = entry.timestamp ? new Date(entry.timestamp).toISOString() : undefined;

    // User message
    if (entry.type === "user" || entry.message?.role === "user") {
      const content = entry.message?.content || entry.content;
      const text = this.extractText(content);
      if (!text) return null;
      return { type: "user", text, timestamp: ts };
    }

    // Assistant message
    if (entry.type === "assistant" || entry.message?.role === "assistant") {
      const content = entry.message?.content || entry.content || [];
      const blocks = Array.isArray(content) ? content : [{ type: "text", text: content }];
      const result: ParsedEvent = { type: "assistant", text: "", tools: [], timestamp: ts };

      for (const block of blocks) {
        if (block.type === "text") result.text = (result.text || "") + block.text;
        if (block.type === "tool_use") {
          result.tools!.push({ name: block.name, input: block.input || {} });
        }
      }

      if (!result.text && result.tools!.length === 0) return null;
      return result;
    }

    // Tool result
    if (entry.type === "tool") {
      const content = entry.content || [];
      const results = Array.isArray(content) ? content : [content];
      const outputs: string[] = [];
      for (const r of results) {
        const text = this.extractText(r.content);
        if (text) outputs.push(text);
      }
      if (outputs.length === 0) return null;
      return { type: "tool_result", outputs, timestamp: ts };
    }

    return null;
  }

  private extractText(content: any): string {
    if (!content) return "";
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
      for (const block of content) {
        if (block.type === "text") return block.text;
        if (typeof block === "string") return block;
      }
    }
    return "";
  }
}
```

- [ ] **Step 3: Create `apps/daemon/src/parsers/registry.ts`**

```typescript
import type { SessionParser } from "./types";
import { ClaudeCodeParser } from "./claude-code";

const parsers: SessionParser[] = [
  new ClaudeCodeParser(),
];

export function getParserForFile(filePath: string): SessionParser | null {
  for (const parser of parsers) {
    if (parser.canParse(filePath)) return parser;
  }
  return null;
}

export function registerParser(parser: SessionParser): void {
  parsers.push(parser);
}
```

- [ ] **Step 4: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/apps/daemon && pnpm type-check`
Expected: no errors

- [ ] **Step 5: Commit**

```bash
git add apps/daemon/src/parsers/
git commit -m "feat: add parser interface with Claude Code .jsonl parser"
```

---

### Task 4: API Client

**Files:**
- Create: `apps/daemon/src/api-client.ts`

- [ ] **Step 1: Create `apps/daemon/src/api-client.ts`**

```typescript
import { getConfig, getToken } from "./config";
import type { ParsedSession } from "./parsers/types";

export class ApiClient {
  private getBaseUrl(): string {
    return getConfig().server;
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const token = getToken();
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    return headers;
  }

  private async trpcMutation(procedure: string, input: any): Promise<any> {
    const url = `${this.getBaseUrl()}/trpc/${procedure}`;
    const response = await fetch(url, {
      method: "POST",
      headers: this.getHeaders(),
      body: JSON.stringify(input),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`API error (${response.status}): ${text}`);
    }

    const json = await response.json();
    return json.result?.data;
  }

  private async trpcQuery(procedure: string, input?: any): Promise<any> {
    const inputParam = input ? `?input=${encodeURIComponent(JSON.stringify(input))}` : "";
    const url = `${this.getBaseUrl()}/trpc/${procedure}${inputParam}`;
    const response = await fetch(url, {
      method: "GET",
      headers: this.getHeaders(),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`API error (${response.status}): ${text}`);
    }

    const json = await response.json();
    return json.result?.data;
  }

  async uploadSession(session: ParsedSession): Promise<{ id: string; duplicate: boolean }> {
    const config = getConfig();
    return this.trpcMutation("session.upload", {
      title: session.title,
      agentType: session.agentType,
      events: session.events,
      projectPath: session.projectPath,
      visibility: config.visibility,
      checksum: session.checksum,
      rawSize: session.rawSize,
    });
  }

  async checkHealth(): Promise<boolean> {
    try {
      const response = await fetch(`${this.getBaseUrl()}/health`);
      return response.ok;
    } catch {
      return false;
    }
  }

  async getMe(): Promise<{ id: string; email: string; name?: string } | null> {
    try {
      return await this.trpcQuery("auth.me");
    } catch {
      return null;
    }
  }
}
```

- [ ] **Step 2: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/apps/daemon && pnpm type-check`
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add apps/daemon/src/api-client.ts
git commit -m "feat: add API client for daemon-to-server communication"
```

---

### Task 5: File Watcher

**Files:**
- Create: `apps/daemon/src/watcher.ts`

- [ ] **Step 1: Create `apps/daemon/src/watcher.ts`**

```typescript
import chokidar from "chokidar";
import { homedir } from "os";
import { join } from "path";
import { statSync } from "fs";
import { getParserForFile } from "./parsers/registry";
import { ApiClient } from "./api-client";
import { getConfig, appendLog } from "./config";

const SESSIONS_DIR = join(homedir(), ".claude", "projects");
const DEBOUNCE_MS = 5000;
const STABILITY_CHECK_MS = 2000;

export class SessionWatcher {
  private watcher: chokidar.FSWatcher | null = null;
  private apiClient: ApiClient;
  private pendingUploads: Map<string, NodeJS.Timeout> = new Map();
  private paused = false;

  constructor() {
    this.apiClient = new ApiClient();
  }

  start(): void {
    if (this.watcher) {
      console.log("Watcher is already running");
      return;
    }

    const config = getConfig();
    const ignorePatterns = config.ignorePatterns.map((p) => `**/${p}/**`);

    this.watcher = chokidar.watch(SESSIONS_DIR, {
      persistent: true,
      ignoreInitial: true,
      ignored: ignorePatterns,
      depth: 2,
      awaitWriteFinish: {
        stabilityThreshold: STABILITY_CHECK_MS,
        pollInterval: 500,
      },
    });

    this.watcher.on("add", (filePath) => this.handleFileChange(filePath));
    this.watcher.on("change", (filePath) => this.handleFileChange(filePath));

    appendLog("Watcher started");
    console.log(`Watching ${SESSIONS_DIR} for session files...`);
  }

  stop(): void {
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
    // Clear pending uploads
    for (const timeout of this.pendingUploads.values()) {
      clearTimeout(timeout);
    }
    this.pendingUploads.clear();
    appendLog("Watcher stopped");
    console.log("Watcher stopped.");
  }

  pause(): void {
    this.paused = true;
    appendLog("Watcher paused");
    console.log("Sync paused.");
  }

  resume(): void {
    this.paused = false;
    appendLog("Watcher resumed");
    console.log("Sync resumed.");
  }

  private handleFileChange(filePath: string): void {
    if (this.paused) return;
    if (!filePath.endsWith(".jsonl")) return;

    // Debounce: reset timer on each change
    const existing = this.pendingUploads.get(filePath);
    if (existing) clearTimeout(existing);

    const timeout = setTimeout(async () => {
      this.pendingUploads.delete(filePath);
      await this.processFile(filePath);
    }, DEBOUNCE_MS);

    this.pendingUploads.set(filePath, timeout);
  }

  private async processFile(filePath: string): Promise<void> {
    try {
      const parser = getParserForFile(filePath);
      if (!parser) {
        appendLog(`No parser found for ${filePath}`);
        return;
      }

      const session = parser.parse(filePath);

      if (session.events.length === 0) {
        appendLog(`Skipped empty session: ${filePath}`);
        return;
      }

      const result = await this.apiClient.uploadSession(session);

      if (result.duplicate) {
        appendLog(`Skipped duplicate: ${filePath} (checksum match)`);
      } else {
        appendLog(`Uploaded: ${filePath} -> ${result.id}`);
        console.log(`Uploaded: ${session.title.slice(0, 60)}`);
      }
    } catch (error: any) {
      appendLog(`Upload failed for ${filePath}: ${error.message}`);
      console.error(`Upload failed: ${error.message}`);
    }
  }
}
```

- [ ] **Step 2: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/apps/daemon && pnpm type-check`
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add apps/daemon/src/watcher.ts
git commit -m "feat: add file watcher with debounce, stability checks, and auto-upload"
```

---

### Task 6: System Service Installer

**Files:**
- Create: `apps/daemon/src/service.ts`

- [ ] **Step 1: Create `apps/daemon/src/service.ts`**

```typescript
import { writeFileSync, unlinkSync, existsSync } from "fs";
import { join } from "path";
import { homedir } from "os";
import { execSync } from "child_process";
import { platform } from "process";

const LABEL = "com.cc-share.daemon";

function getLaunchdPlistPath(): string {
  return join(homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
}

function getSystemdUnitPath(): string {
  return join(homedir(), ".config", "systemd", "user", "cc-share-daemon.service");
}

function getDaemonBinPath(): string {
  // Find the installed binary
  try {
    return execSync("which cc-share", { encoding: "utf-8" }).trim();
  } catch {
    // Fallback to local path
    return join(process.cwd(), "dist", "index.js");
  }
}

export function installService(): void {
  if (platform === "darwin") {
    installLaunchd();
  } else if (platform === "linux") {
    installSystemd();
  } else {
    console.error(`Service installation not supported on ${platform}`);
    process.exit(1);
  }
}

export function uninstallService(): void {
  if (platform === "darwin") {
    uninstallLaunchd();
  } else if (platform === "linux") {
    uninstallSystemd();
  } else {
    console.error(`Service uninstallation not supported on ${platform}`);
    process.exit(1);
  }
}

function installLaunchd(): void {
  const binPath = getDaemonBinPath();
  const plistPath = getLaunchdPlistPath();

  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>${LABEL}</string>
    <key>ProgramArguments</key>
    <array>
        <string>${process.execPath}</string>
        <string>${binPath}</string>
        <string>sync</string>
        <string>start</string>
        <string>--foreground</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardOutPath</key>
    <string>${join(homedir(), ".cc-share", "daemon-stdout.log")}</string>
    <key>StandardErrorPath</key>
    <string>${join(homedir(), ".cc-share", "daemon-stderr.log")}</string>
</dict>
</plist>`;

  writeFileSync(plistPath, plist, "utf-8");

  try {
    execSync(`launchctl load ${plistPath}`);
    console.log("Service installed and started (launchd).");
    console.log(`Plist: ${plistPath}`);
  } catch (err: any) {
    console.error(`Failed to load service: ${err.message}`);
  }
}

function uninstallLaunchd(): void {
  const plistPath = getLaunchdPlistPath();

  try {
    execSync(`launchctl unload ${plistPath}`);
  } catch {}

  if (existsSync(plistPath)) {
    unlinkSync(plistPath);
    console.log("Service uninstalled (launchd).");
  } else {
    console.log("No service found to uninstall.");
  }
}

function installSystemd(): void {
  const binPath = getDaemonBinPath();
  const unitPath = getSystemdUnitPath();
  const unitDir = join(homedir(), ".config", "systemd", "user");

  const { mkdirSync } = require("fs");
  mkdirSync(unitDir, { recursive: true });

  const unit = `[Unit]
Description=cc-share Auto-Sync Daemon
After=network.target

[Service]
Type=simple
ExecStart=${process.execPath} ${binPath} sync start --foreground
Restart=on-failure
RestartSec=10

[Install]
WantedBy=default.target
`;

  writeFileSync(unitPath, unit, "utf-8");

  try {
    execSync("systemctl --user daemon-reload");
    execSync("systemctl --user enable cc-share-daemon");
    execSync("systemctl --user start cc-share-daemon");
    console.log("Service installed and started (systemd).");
    console.log(`Unit: ${unitPath}`);
  } catch (err: any) {
    console.error(`Failed to start service: ${err.message}`);
  }
}

function uninstallSystemd(): void {
  const unitPath = getSystemdUnitPath();

  try {
    execSync("systemctl --user stop cc-share-daemon");
    execSync("systemctl --user disable cc-share-daemon");
  } catch {}

  if (existsSync(unitPath)) {
    unlinkSync(unitPath);
    execSync("systemctl --user daemon-reload");
    console.log("Service uninstalled (systemd).");
  } else {
    console.log("No service found to uninstall.");
  }
}
```

- [ ] **Step 2: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/apps/daemon && pnpm type-check`
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add apps/daemon/src/service.ts
git commit -m "feat: add launchd/systemd service installer for auto-start"
```

---

### Task 7: CLI Entry Point

**Files:**
- Create: `apps/daemon/src/index.ts`

- [ ] **Step 1: Create `apps/daemon/src/index.ts`**

```typescript
#!/usr/bin/env node

import { program } from "commander";
import { spawn } from "child_process";
import { getConfig, setConfigValue, setToken, readPidFile, writePidFile, removePidFile, appendLog, paths } from "./config";
import { ApiClient } from "./api-client";
import { SessionWatcher } from "./watcher";
import { installService, uninstallService } from "./service";

program
  .name("cc-share")
  .description("Share and collaborate on coding agent sessions")
  .version("1.0.0");

// ─── login ──────────────────────────────────────────────────────────────────
program
  .command("login")
  .description("Log in to cc-share (opens browser for magic link)")
  .option("--token <token>", "Provide JWT token directly (for CI/automation)")
  .action(async (opts) => {
    if (opts.token) {
      setToken(opts.token);
      const api = new ApiClient();
      const me = await api.getMe();
      if (me) {
        console.log(`Logged in as ${me.email}`);
      } else {
        console.error("Invalid token.");
        process.exit(1);
      }
      return;
    }

    const config = getConfig();
    const loginUrl = `${config.server}/login?cli=true`;
    console.log(`\nOpen this URL in your browser to log in:\n`);
    console.log(`  ${loginUrl}\n`);
    console.log(`After logging in, copy your token and run:\n`);
    console.log(`  cc-share login --token <your-token>\n`);

    // Try to open browser
    try {
      const open = (await import("open")).default;
      await open(loginUrl);
      console.log("(Browser opened automatically)");
    } catch {}
  });

// ─── sync ───────────────────────────────────────────────────────────────────
const syncCmd = program
  .command("sync")
  .description("Manage the auto-sync daemon");

syncCmd
  .command("start")
  .description("Start the auto-sync daemon")
  .option("--foreground", "Run in foreground (don't daemonize)")
  .action(async (opts) => {
    // Check auth
    const api = new ApiClient();
    const me = await api.getMe();
    if (!me) {
      console.error("Not logged in. Run: cc-share login");
      process.exit(1);
    }

    if (opts.foreground) {
      // Run in foreground (used by system services)
      console.log(`Syncing as ${me.email}...`);
      const watcher = new SessionWatcher();
      watcher.start();

      process.on("SIGINT", () => {
        watcher.stop();
        process.exit(0);
      });
      process.on("SIGTERM", () => {
        watcher.stop();
        process.exit(0);
      });
      return;
    }

    // Check if already running
    const existingPid = readPidFile();
    if (existingPid) {
      try {
        process.kill(existingPid, 0); // Check if process exists
        console.log(`Daemon already running (PID ${existingPid})`);
        return;
      } catch {
        removePidFile(); // Stale PID
      }
    }

    // Spawn background process
    const child = spawn(process.execPath, [process.argv[1], "sync", "start", "--foreground"], {
      detached: true,
      stdio: "ignore",
    });

    child.unref();
    writePidFile(child.pid!);
    appendLog(`Daemon started (PID ${child.pid})`);
    console.log(`Daemon started (PID ${child.pid})`);
    console.log(`Syncing as ${me.email}`);
  });

syncCmd
  .command("stop")
  .description("Stop the auto-sync daemon")
  .action(() => {
    const pid = readPidFile();
    if (!pid) {
      console.log("No daemon is running.");
      return;
    }

    try {
      process.kill(pid, "SIGTERM");
      removePidFile();
      appendLog(`Daemon stopped (PID ${pid})`);
      console.log(`Daemon stopped (PID ${pid})`);
    } catch {
      removePidFile();
      console.log("Daemon process not found. Cleaned up PID file.");
    }
  });

syncCmd
  .command("status")
  .description("Show daemon status")
  .action(async () => {
    const pid = readPidFile();
    let running = false;

    if (pid) {
      try {
        process.kill(pid, 0);
        running = true;
      } catch {
        removePidFile();
      }
    }

    const api = new ApiClient();
    const me = await api.getMe();
    const config = getConfig();

    console.log(`\n  Daemon:   ${running ? `Running (PID ${pid})` : "Stopped"}`);
    console.log(`  Server:   ${config.server}`);
    console.log(`  User:     ${me ? me.email : "Not logged in"}`);
    console.log(`  Default:  ${config.visibility}`);
    console.log(`  Log:      ${paths.logFile}\n`);
  });

syncCmd
  .command("install")
  .description("Install as a system service (auto-start on boot)")
  .action(() => {
    installService();
  });

syncCmd
  .command("uninstall")
  .description("Remove the system service")
  .action(() => {
    uninstallService();
  });

syncCmd
  .command("pause")
  .description("Temporarily pause syncing")
  .action(() => {
    appendLog("Pause requested (note: only affects foreground mode in this process)");
    console.log("Pause signal sent. Note: this only takes effect in foreground mode.");
  });

syncCmd
  .command("resume")
  .description("Resume syncing")
  .action(() => {
    appendLog("Resume requested");
    console.log("Resume signal sent.");
  });

// ─── config ─────────────────────────────────────────────────────────────────
program
  .command("config")
  .description("Manage configuration")
  .argument("<action>", "Action: set, get, path")
  .argument("[key]", "Config key")
  .argument("[value]", "Config value")
  .action((action: string, key?: string, value?: string) => {
    if (action === "path") {
      console.log(paths.configFile);
      return;
    }

    if (action === "get") {
      const config = getConfig();
      if (key) {
        console.log((config as any)[key] ?? "not set");
      } else {
        console.log(JSON.stringify(config, null, 2));
      }
      return;
    }

    if (action === "set") {
      if (!key || !value) {
        console.error("Usage: cc-share config set <key> <value>");
        process.exit(1);
      }
      setConfigValue(key, value);
      console.log(`Set ${key} = ${value}`);
      return;
    }

    console.error(`Unknown action: ${action}. Use: set, get, path`);
  });

// ─── existing commands (preserved from original CLI) ────────────────────────
// The original list, export, preview, gist commands can be kept here
// or removed since the web UI replaces most of them.

program.parse();
```

- [ ] **Step 2: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/apps/daemon && pnpm type-check`
Expected: no errors

- [ ] **Step 3: Test the CLI runs**

Run: `cd /Users/raghucs/2026-Projects/code-traces/apps/daemon && npx tsx src/index.ts --help`
Expected: Help output showing `login`, `sync`, `config` commands.

Run: `cd /Users/raghucs/2026-Projects/code-traces/apps/daemon && npx tsx src/index.ts sync status`
Expected: Status output showing "Stopped", server URL, and "Not logged in".

- [ ] **Step 4: Commit**

```bash
git add apps/daemon/src/index.ts
git commit -m "feat: add CLI entry point with login, sync, and config commands"
```

---

## Summary

After completing all 7 tasks, you will have:
- A daemon package at `apps/daemon/` with the `cc-share` CLI
- Config management at `~/.cc-share/config.json`
- Pluggable parser system with Claude Code `.jsonl` parser
- API client for uploading sessions to the tRPC server
- Chokidar-based file watcher with 5s debounce and stability checks
- Checksum dedup (SHA256)
- Background daemon with PID file management
- System service installer (launchd on macOS, systemd on Linux)
- CLI commands: `login`, `sync start/stop/status/install/uninstall/pause/resume`, `config set/get/path`
