# Plan 1: Backend Core — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the complete backend — repo scaffolding, database models, services, tRPC API, and magic link auth — producing a working API that the web UI and daemon can consume.

**Architecture:** pnpm monorepo with Auron-style layered architecture. `packages/database` for Mongoose models, `packages/services` for business logic, `packages/trpc` for API routes. Single Express server hosts tRPC. Magic link auth with JWT sessions.

**Tech Stack:** Node.js, TypeScript, pnpm workspaces, MongoDB/Mongoose, tRPC v11, Zod, Express, jsonwebtoken, nodemailer, crypto

**Spec:** `docs/specs/2026-04-07-cc-share-platform-design.md`

---

## File Structure

```
code-traces/
├── package.json                          # Root workspace config
├── pnpm-workspace.yaml                   # Workspace definitions
├── tsconfig.base.json                    # Shared TS config
├── .env.example                          # Environment template
├── packages/
│   ├── database/
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── src/
│   │   │   ├── index.ts                  # Re-exports all models & types
│   │   │   ├── connection.ts             # Mongoose connection helper
│   │   │   └── models/
│   │   │       ├── user.ts
│   │   │       ├── session.ts
│   │   │       ├── comment.ts
│   │   │       ├── team.ts
│   │   │       └── team-member.ts
│   ├── services/
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── src/
│   │   │   ├── index.ts                  # Re-exports all services
│   │   │   ├── auth-service/
│   │   │   │   ├── index.ts
│   │   │   │   └── models.ts
│   │   │   ├── session-service/
│   │   │   │   ├── index.ts
│   │   │   │   └── models.ts
│   │   │   ├── comment-service/
│   │   │   │   ├── index.ts
│   │   │   │   └── models.ts
│   │   │   └── team-service/
│   │   │       ├── index.ts
│   │   │       └── models.ts
│   └── trpc/
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts                  # Router registration + Express adapter
│           ├── trpc.ts                   # tRPC init, procedures
│           ├── context.ts                # Service instantiation, JWT auth
│           └── routes/
│               ├── auth/
│               │   ├── route.ts
│               │   └── models.ts
│               ├── session/
│               │   ├── route.ts
│               │   └── models.ts
│               ├── comment/
│               │   ├── route.ts
│               │   └── models.ts
│               ├── team/
│               │   ├── route.ts
│               │   └── models.ts
│               └── discover/
│                   ├── route.ts
│                   └── models.ts
├── apps/
│   └── api/
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           └── index.ts                  # Express server entry point
```

---

### Task 1: Repo Scaffolding

**Files:**
- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `tsconfig.base.json`
- Create: `.env.example`
- Create: `.gitignore`

- [ ] **Step 1: Initialize root `package.json`**

```json
{
  "name": "cc-share",
  "version": "1.0.0",
  "private": true,
  "description": "Open-source platform for sharing and collaborating on coding agent sessions",
  "scripts": {
    "dev": "pnpm --filter @cc-share/api dev",
    "build": "pnpm -r build",
    "lint": "pnpm -r lint",
    "type-check": "pnpm -r type-check"
  },
  "engines": {
    "node": ">=18"
  }
}
```

- [ ] **Step 2: Create `pnpm-workspace.yaml`**

```yaml
packages:
  - "packages/*"
  - "apps/*"
```

- [ ] **Step 3: Create `tsconfig.base.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "commonjs",
    "lib": ["ES2022"],
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "exclude": ["node_modules", "dist"]
}
```

- [ ] **Step 4: Create `.env.example`**

```env
DATABASE_URL=mongodb://localhost:27017/cc-share
JWT_SECRET=change-me-to-a-random-string
MAGIC_LINK_SECRET=change-me-to-another-random-string
SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_USER=resend
SMTP_PASS=re_your_api_key
BASE_URL=http://localhost:3000
PORT=4000
```

- [ ] **Step 5: Create `.gitignore`**

```
node_modules/
dist/
.env
*.log
.DS_Store
```

- [ ] **Step 6: Run `pnpm install`**

Run: `cd /Users/raghucs/2026-Projects/code-traces && pnpm install`
Expected: lockfile created, no errors

- [ ] **Step 7: Commit**

```bash
git add package.json pnpm-workspace.yaml tsconfig.base.json .env.example .gitignore pnpm-lock.yaml
git commit -m "chore: scaffold pnpm monorepo with workspace config"
```

---

### Task 2: Database Package Setup

**Files:**
- Create: `packages/database/package.json`
- Create: `packages/database/tsconfig.json`
- Create: `packages/database/src/connection.ts`
- Create: `packages/database/src/index.ts`

- [ ] **Step 1: Create `packages/database/package.json`**

```json
{
  "name": "@cc-share/database",
  "version": "1.0.0",
  "private": true,
  "main": "src/index.ts",
  "scripts": {
    "build": "tsc",
    "type-check": "tsc --noEmit"
  },
  "dependencies": {
    "mongoose": "^8.9.0"
  },
  "devDependencies": {
    "typescript": "^5.7.0"
  }
}
```

- [ ] **Step 2: Create `packages/database/tsconfig.json`**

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

- [ ] **Step 3: Create `packages/database/src/connection.ts`**

```typescript
import mongoose from "mongoose";

let isConnected = false;

export async function connectDatabase(uri: string): Promise<void> {
  if (isConnected) return;

  await mongoose.connect(uri);
  isConnected = true;
  console.log("[database] Connected to MongoDB");
}

export async function disconnectDatabase(): Promise<void> {
  if (!isConnected) return;

  await mongoose.disconnect();
  isConnected = false;
  console.log("[database] Disconnected from MongoDB");
}
```

- [ ] **Step 4: Create `packages/database/src/index.ts`** (empty placeholder, will export models as they're added)

```typescript
export { connectDatabase, disconnectDatabase } from "./connection";
```

- [ ] **Step 5: Install dependencies**

Run: `cd /Users/raghucs/2026-Projects/code-traces && pnpm install`
Expected: packages/database dependencies resolved

- [ ] **Step 6: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/packages/database && pnpm type-check`
Expected: no errors

- [ ] **Step 7: Commit**

```bash
git add packages/database/
git commit -m "feat: add database package with Mongoose connection helper"
```

---

### Task 3: User Model

**Files:**
- Create: `packages/database/src/models/user.ts`
- Modify: `packages/database/src/index.ts`

- [ ] **Step 1: Create `packages/database/src/models/user.ts`**

```typescript
import { Schema, model, Document } from "mongoose";

export interface IUser extends Document {
  email: string;
  name?: string;
  avatarUrl?: string;
  magicLinkToken?: string;
  magicLinkExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: false, trim: true },
    avatarUrl: { type: String, required: false },
    magicLinkToken: { type: String, required: false },
    magicLinkExpiresAt: { type: Date, required: false },
  },
  { timestamps: true },
);

userSchema.index({ email: 1 }, { unique: true });

export const User = model<IUser>("user", userSchema);
export default User;
```

- [ ] **Step 2: Update `packages/database/src/index.ts`**

```typescript
export { connectDatabase, disconnectDatabase } from "./connection";

// Models
export { User } from "./models/user";

// Types
export type { IUser } from "./models/user";
```

- [ ] **Step 3: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/packages/database && pnpm type-check`
Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add packages/database/src/models/user.ts packages/database/src/index.ts
git commit -m "feat: add User model with magic link fields"
```

---

### Task 4: Session Model

**Files:**
- Create: `packages/database/src/models/session.ts`
- Modify: `packages/database/src/index.ts`

- [ ] **Step 1: Create `packages/database/src/models/session.ts`**

```typescript
import { Schema, model, Document, Types } from "mongoose";

export interface IParsedTool {
  name: string;
  input: Record<string, unknown>;
}

export interface IParsedEvent {
  type: "user" | "assistant" | "tool_call" | "tool_result";
  text?: string;
  tools?: IParsedTool[];
  outputs?: string[];
  timestamp?: Date;
}

export type SessionVisibility = "public" | "private" | "unlisted";
export type AgentType = "claude-code" | "cursor" | "codex" | "gemini-cli" | "other";

export interface ISession extends Document {
  title: string;
  agentType: AgentType;
  projectPath?: string;
  eventCount: number;
  events: IParsedEvent[];
  uploadedBy: Types.ObjectId;
  visibility: SessionVisibility;
  checksum: string;
  rawSize?: number;
  teamId?: Types.ObjectId;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const parsedToolSchema = new Schema<IParsedTool>(
  {
    name: { type: String, required: true },
    input: { type: Schema.Types.Mixed, required: true },
  },
  { _id: false },
);

const parsedEventSchema = new Schema<IParsedEvent>(
  {
    type: {
      type: String,
      required: true,
      enum: ["user", "assistant", "tool_call", "tool_result"],
    },
    text: { type: String, required: false },
    tools: { type: [parsedToolSchema], required: false },
    outputs: { type: [String], required: false },
    timestamp: { type: Date, required: false },
  },
  { _id: false },
);

const sessionSchema = new Schema<ISession>(
  {
    title: { type: String, required: true, trim: true },
    agentType: {
      type: String,
      required: true,
      enum: ["claude-code", "cursor", "codex", "gemini-cli", "other"],
    },
    projectPath: { type: String, required: false },
    eventCount: { type: Number, required: true },
    events: { type: [parsedEventSchema], required: true },
    uploadedBy: { type: Schema.Types.ObjectId, required: true, ref: "user" },
    visibility: {
      type: String,
      required: true,
      enum: ["public", "private", "unlisted"],
      default: "private",
    },
    checksum: { type: String, required: true, unique: true },
    rawSize: { type: Number, required: false },
    teamId: { type: Schema.Types.ObjectId, required: false, ref: "team" },
    isDeleted: { type: Boolean, required: false, default: false },
  },
  { timestamps: true },
);

sessionSchema.index({ uploadedBy: 1 });
sessionSchema.index({ checksum: 1 }, { unique: true });
sessionSchema.index({ visibility: 1, createdAt: -1 });
sessionSchema.index({ teamId: 1 });
sessionSchema.index({ title: "text" });

export const Session = model<ISession>("session", sessionSchema);
export default Session;
```

- [ ] **Step 2: Update `packages/database/src/index.ts`**

```typescript
export { connectDatabase, disconnectDatabase } from "./connection";

// Models
export { User } from "./models/user";
export { Session } from "./models/session";

// Types
export type { IUser } from "./models/user";
export type {
  ISession,
  IParsedEvent,
  IParsedTool,
  SessionVisibility,
  AgentType,
} from "./models/session";
```

- [ ] **Step 3: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/packages/database && pnpm type-check`
Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add packages/database/src/models/session.ts packages/database/src/index.ts
git commit -m "feat: add Session model with parsed events and visibility"
```

---

### Task 5: Comment Model

**Files:**
- Create: `packages/database/src/models/comment.ts`
- Modify: `packages/database/src/index.ts`

- [ ] **Step 1: Create `packages/database/src/models/comment.ts`**

```typescript
import { Schema, model, Document, Types } from "mongoose";

export interface IComment extends Document {
  sessionId: Types.ObjectId;
  authorId: Types.ObjectId;
  body: string;
  parentId?: Types.ObjectId;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const commentSchema = new Schema<IComment>(
  {
    sessionId: { type: Schema.Types.ObjectId, required: true, ref: "session" },
    authorId: { type: Schema.Types.ObjectId, required: true, ref: "user" },
    body: { type: String, required: true, trim: true },
    parentId: { type: Schema.Types.ObjectId, required: false, ref: "comment" },
    isDeleted: { type: Boolean, required: false, default: false },
  },
  { timestamps: true },
);

commentSchema.index({ sessionId: 1, createdAt: 1 });
commentSchema.index({ parentId: 1 });

export const Comment = model<IComment>("comment", commentSchema);
export default Comment;
```

- [ ] **Step 2: Update `packages/database/src/index.ts`**

```typescript
export { connectDatabase, disconnectDatabase } from "./connection";

// Models
export { User } from "./models/user";
export { Session } from "./models/session";
export { Comment } from "./models/comment";

// Types
export type { IUser } from "./models/user";
export type {
  ISession,
  IParsedEvent,
  IParsedTool,
  SessionVisibility,
  AgentType,
} from "./models/session";
export type { IComment } from "./models/comment";
```

- [ ] **Step 3: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/packages/database && pnpm type-check`
Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add packages/database/src/models/comment.ts packages/database/src/index.ts
git commit -m "feat: add Comment model with threading support"
```

---

### Task 6: Team & TeamMember Models

**Files:**
- Create: `packages/database/src/models/team.ts`
- Create: `packages/database/src/models/team-member.ts`
- Modify: `packages/database/src/index.ts`

- [ ] **Step 1: Create `packages/database/src/models/team.ts`**

```typescript
import { Schema, model, Document, Types } from "mongoose";

export interface ITeam extends Document {
  name: string;
  slug: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const teamSchema = new Schema<ITeam>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    createdBy: { type: Schema.Types.ObjectId, required: true, ref: "user" },
  },
  { timestamps: true },
);

teamSchema.index({ slug: 1 }, { unique: true });

export const Team = model<ITeam>("team", teamSchema);
export default Team;
```

- [ ] **Step 2: Create `packages/database/src/models/team-member.ts`**

```typescript
import { Schema, model, Document, Types } from "mongoose";

export type TeamRole = "owner" | "admin" | "member";

export interface ITeamMember extends Document {
  teamId: Types.ObjectId;
  userId: Types.ObjectId;
  role: TeamRole;
  createdAt: Date;
  updatedAt: Date;
}

const teamMemberSchema = new Schema<ITeamMember>(
  {
    teamId: { type: Schema.Types.ObjectId, required: true, ref: "team" },
    userId: { type: Schema.Types.ObjectId, required: true, ref: "user" },
    role: {
      type: String,
      required: true,
      enum: ["owner", "admin", "member"],
      default: "member",
    },
  },
  { timestamps: true },
);

teamMemberSchema.index({ teamId: 1, userId: 1 }, { unique: true });
teamMemberSchema.index({ userId: 1 });

export const TeamMember = model<ITeamMember>("team_member", teamMemberSchema);
export default TeamMember;
```

- [ ] **Step 3: Update `packages/database/src/index.ts`**

```typescript
export { connectDatabase, disconnectDatabase } from "./connection";

// Models
export { User } from "./models/user";
export { Session } from "./models/session";
export { Comment } from "./models/comment";
export { Team } from "./models/team";
export { TeamMember } from "./models/team-member";

// Types
export type { IUser } from "./models/user";
export type {
  ISession,
  IParsedEvent,
  IParsedTool,
  SessionVisibility,
  AgentType,
} from "./models/session";
export type { IComment } from "./models/comment";
export type { ITeam } from "./models/team";
export type { ITeamMember, TeamRole } from "./models/team-member";
```

- [ ] **Step 4: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/packages/database && pnpm type-check`
Expected: no errors

- [ ] **Step 5: Commit**

```bash
git add packages/database/src/models/team.ts packages/database/src/models/team-member.ts packages/database/src/index.ts
git commit -m "feat: add Team and TeamMember models"
```

---

### Task 7: Services Package Setup + Auth Service

**Files:**
- Create: `packages/services/package.json`
- Create: `packages/services/tsconfig.json`
- Create: `packages/services/src/auth-service/models.ts`
- Create: `packages/services/src/auth-service/index.ts`
- Create: `packages/services/src/index.ts`

- [ ] **Step 1: Create `packages/services/package.json`**

```json
{
  "name": "@cc-share/services",
  "version": "1.0.0",
  "private": true,
  "main": "src/index.ts",
  "scripts": {
    "build": "tsc",
    "type-check": "tsc --noEmit"
  },
  "dependencies": {
    "@cc-share/database": "workspace:*",
    "mongoose": "^8.9.0",
    "zod": "^3.24.0",
    "jsonwebtoken": "^9.0.0",
    "nodemailer": "^6.9.0"
  },
  "devDependencies": {
    "@types/jsonwebtoken": "^9.0.0",
    "@types/nodemailer": "^6.4.0",
    "typescript": "^5.7.0"
  }
}
```

- [ ] **Step 2: Create `packages/services/tsconfig.json`**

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

- [ ] **Step 3: Create `packages/services/src/auth-service/models.ts`**

```typescript
import { z } from "zod";

export const sendMagicLinkPayload = z.object({
  email: z.string().email().describe("user email address"),
});

export type SendMagicLinkPayload = z.infer<typeof sendMagicLinkPayload>;

export const verifyMagicLinkPayload = z.object({
  token: z.string().describe("magic link token"),
});

export type VerifyMagicLinkPayload = z.infer<typeof verifyMagicLinkPayload>;
```

- [ ] **Step 4: Create `packages/services/src/auth-service/index.ts`**

```typescript
import { User } from "@cc-share/database";
import { sendMagicLinkPayload, SendMagicLinkPayload, verifyMagicLinkPayload, VerifyMagicLinkPayload } from "./models";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import nodemailer from "nodemailer";

export interface AuthServiceConfig {
  jwtSecret: string;
  magicLinkSecret: string;
  baseUrl: string;
  smtp: {
    host: string;
    port: number;
    user: string;
    pass: string;
  };
}

class AuthService {
  private config: AuthServiceConfig;
  private transporter: nodemailer.Transporter;

  constructor(config: AuthServiceConfig) {
    this.config = config;
    this.transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass,
      },
    });
  }

  public async sendMagicLink(payload: SendMagicLinkPayload): Promise<{ sent: boolean }> {
    const input = await sendMagicLinkPayload.parseAsync(payload);
    const email = input.email.toLowerCase().trim();

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    await User.findOneAndUpdate(
      { email },
      {
        email,
        magicLinkToken: token,
        magicLinkExpiresAt: expiresAt,
      },
      { upsert: true, new: true },
    );

    const magicUrl = `${this.config.baseUrl}/verify?token=${token}`;

    await this.transporter.sendMail({
      from: `"cc-share" <noreply@${this.config.smtp.host}>`,
      to: email,
      subject: "Your cc-share login link",
      html: `
        <p>Click the link below to log in to cc-share:</p>
        <p><a href="${magicUrl}">${magicUrl}</a></p>
        <p>This link expires in 15 minutes.</p>
      `,
    });

    return { sent: true };
  }

  public async verifyMagicLink(payload: VerifyMagicLinkPayload): Promise<{ token: string; user: { id: string; email: string; name?: string } }> {
    const input = await verifyMagicLinkPayload.parseAsync(payload);

    const user = await User.findOne({
      magicLinkToken: input.token,
      magicLinkExpiresAt: { $gt: new Date() },
    });

    if (!user) {
      throw new Error("Invalid or expired magic link");
    }

    // Clear the magic link token
    await User.updateOne(
      { _id: user._id },
      { $unset: { magicLinkToken: 1, magicLinkExpiresAt: 1 } },
    );

    const jwtToken = jwt.sign(
      { userId: user._id.toString(), email: user.email },
      this.config.jwtSecret,
      { expiresIn: "30d" },
    );

    return {
      token: jwtToken,
      user: {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
      },
    };
  }

  public async getUserFromToken(token: string): Promise<{ id: string; email: string; name?: string; avatarUrl?: string } | null> {
    try {
      const decoded = jwt.verify(token, this.config.jwtSecret) as { userId: string; email: string };
      const user = await User.findById(decoded.userId);
      if (!user) return null;

      return {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
      };
    } catch {
      return null;
    }
  }
}

export default AuthService;
```

- [ ] **Step 5: Create `packages/services/src/index.ts`**

```typescript
export { default as AuthService } from "./auth-service";
export type { AuthServiceConfig } from "./auth-service";
```

- [ ] **Step 6: Install dependencies**

Run: `cd /Users/raghucs/2026-Projects/code-traces && pnpm install`
Expected: workspace dependencies resolved

- [ ] **Step 7: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/packages/services && pnpm type-check`
Expected: no errors

- [ ] **Step 8: Commit**

```bash
git add packages/services/
git commit -m "feat: add services package with AuthService (magic link + JWT)"
```

---

### Task 8: Session Service

**Files:**
- Create: `packages/services/src/session-service/models.ts`
- Create: `packages/services/src/session-service/index.ts`
- Modify: `packages/services/src/index.ts`

- [ ] **Step 1: Create `packages/services/src/session-service/models.ts`**

```typescript
import { z } from "zod";

const parsedToolSchema = z.object({
  name: z.string(),
  input: z.record(z.unknown()),
});

const parsedEventSchema = z.object({
  type: z.enum(["user", "assistant", "tool_call", "tool_result"]),
  text: z.string().optional(),
  tools: z.array(parsedToolSchema).optional(),
  outputs: z.array(z.string()).optional(),
  timestamp: z.string().optional(),
});

export const uploadSessionPayload = z.object({
  title: z.string().describe("session title"),
  agentType: z.enum(["claude-code", "cursor", "codex", "gemini-cli", "other"]).describe("agent type"),
  projectPath: z.string().optional().describe("original project directory"),
  events: z.array(parsedEventSchema).describe("parsed session events"),
  visibility: z.enum(["public", "private", "unlisted"]).default("private").describe("session visibility"),
  checksum: z.string().describe("SHA256 checksum of raw file"),
  rawSize: z.number().optional().describe("byte size of original file"),
  uploadedBy: z.string().describe("user id"),
  teamId: z.string().optional().describe("team id"),
});

export type UploadSessionPayload = z.infer<typeof uploadSessionPayload>;

export const updateSessionPayload = z.object({
  title: z.string().optional().describe("session title"),
  visibility: z.enum(["public", "private", "unlisted"]).optional().describe("session visibility"),
});

export type UpdateSessionPayload = z.infer<typeof updateSessionPayload>;

export const listSessionOptions = z.object({
  uploadedBy: z.string().optional().describe("filter by uploader"),
  teamId: z.string().optional().describe("filter by team"),
  agentType: z.enum(["claude-code", "cursor", "codex", "gemini-cli", "other"]).optional(),
  visibility: z.enum(["public", "private", "unlisted"]).optional(),
  q: z.string().optional().describe("search query"),
  limit: z.number().min(1).max(100).default(10),
  continuationToken: z.string().optional().describe("pagination token"),
});

export type ListSessionOptions = z.infer<typeof listSessionOptions>;
```

- [ ] **Step 2: Create `packages/services/src/session-service/index.ts`**

```typescript
import { Session } from "@cc-share/database";
import {
  uploadSessionPayload,
  UploadSessionPayload,
  updateSessionPayload,
  UpdateSessionPayload,
  listSessionOptions,
  ListSessionOptions,
} from "./models";
import { Types } from "mongoose";

class SessionService {
  public async uploadSession(payload: UploadSessionPayload) {
    const input = await uploadSessionPayload.parseAsync(payload);

    // Check for duplicate by checksum
    const existing = await Session.findOne({ checksum: input.checksum });
    if (existing) {
      return {
        id: existing._id.toString(),
        duplicate: true,
      };
    }

    const session = await Session.create({
      title: input.title.trim(),
      agentType: input.agentType,
      projectPath: input.projectPath,
      eventCount: input.events.length,
      events: input.events,
      uploadedBy: new Types.ObjectId(input.uploadedBy),
      visibility: input.visibility,
      checksum: input.checksum,
      rawSize: input.rawSize,
      teamId: input.teamId ? new Types.ObjectId(input.teamId) : undefined,
    });

    return {
      id: session._id.toString(),
      duplicate: false,
    };
  }

  public async getSessionById(id: string, requesterId?: string) {
    const session = await Session.findOne({
      _id: new Types.ObjectId(id),
      isDeleted: { $ne: true },
    });

    if (!session) throw new Error("Session not found");

    // Private sessions require the uploader to view
    if (session.visibility === "private") {
      if (!requesterId || session.uploadedBy.toString() !== requesterId) {
        throw new Error("Session not found");
      }
    }

    return {
      id: session._id.toString(),
      title: session.title,
      agentType: session.agentType,
      projectPath: session.projectPath,
      eventCount: session.eventCount,
      events: session.events,
      uploadedBy: session.uploadedBy.toString(),
      visibility: session.visibility,
      checksum: session.checksum,
      rawSize: session.rawSize,
      teamId: session.teamId?.toString(),
      createdAt: session.createdAt.toISOString(),
      updatedAt: session.updatedAt.toISOString(),
    };
  }

  public async listSessions(userId: string, opts?: ListSessionOptions) {
    const options = opts ? await listSessionOptions.parseAsync(opts) : { limit: 10 };
    const limit = options.limit;

    const conditions: any[] = [{ isDeleted: { $ne: true } }];

    if (options.uploadedBy) {
      conditions.push({ uploadedBy: new Types.ObjectId(options.uploadedBy) });
    }
    if (options.teamId) {
      conditions.push({ teamId: new Types.ObjectId(options.teamId) });
    }
    if (options.agentType) {
      conditions.push({ agentType: options.agentType });
    }
    if (options.visibility) {
      conditions.push({ visibility: options.visibility });
    } else {
      // If no visibility filter, show user's own + public
      conditions.push({
        $or: [
          { uploadedBy: new Types.ObjectId(userId) },
          { visibility: "public" },
          { visibility: "unlisted" },
        ],
      });
    }
    if (options.q) {
      conditions.push({ $text: { $search: options.q } });
    }
    if (options.continuationToken) {
      conditions.push({
        _id: { $lt: new Types.ObjectId(options.continuationToken) },
      });
    }

    const sessions = await Session.find({ $and: conditions })
      .sort({ _id: -1 })
      .limit(limit + 1)
      .select("-events"); // Exclude events from list queries

    const hasMore = sessions.length > limit;
    const items = hasMore ? sessions.slice(0, limit) : sessions;
    const nextToken = hasMore ? items[items.length - 1]?._id.toString() : null;

    return {
      sessions: items.map((s) => ({
        id: s._id.toString(),
        title: s.title,
        agentType: s.agentType,
        projectPath: s.projectPath,
        eventCount: s.eventCount,
        uploadedBy: s.uploadedBy.toString(),
        visibility: s.visibility,
        teamId: s.teamId?.toString(),
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
      })),
      hasMore,
      continuationToken: nextToken,
    };
  }

  public async updateSession(id: string, userId: string, payload: UpdateSessionPayload) {
    const input = await updateSessionPayload.parseAsync(payload);

    if (!input.title && !input.visibility) {
      throw new Error("At least one field is required for update");
    }

    const updateFields: any = {};
    if (input.title) updateFields.title = input.title.trim();
    if (input.visibility) updateFields.visibility = input.visibility;

    const session = await Session.findOneAndUpdate(
      {
        $and: [
          { _id: new Types.ObjectId(id) },
          { uploadedBy: new Types.ObjectId(userId) },
          { isDeleted: { $ne: true } },
        ],
      },
      { $set: updateFields },
      { new: true },
    );

    if (!session) throw new Error("Session not found");

    return {
      id: session._id.toString(),
      title: session.title,
      agentType: session.agentType,
      visibility: session.visibility,
      updatedAt: session.updatedAt.toISOString(),
    };
  }

  public async deleteSession(id: string, userId: string) {
    const session = await Session.findOneAndUpdate(
      {
        $and: [
          { _id: new Types.ObjectId(id) },
          { uploadedBy: new Types.ObjectId(userId) },
        ],
      },
      { $set: { isDeleted: true } },
      { new: true },
    );

    if (!session) throw new Error("Session not found");
    return { deleted: true };
  }

  public async getRecentPublicSessions(opts?: { limit?: number; continuationToken?: string }) {
    const limit = opts?.limit ?? 20;
    const conditions: any[] = [
      { visibility: "public" },
      { isDeleted: { $ne: true } },
    ];

    if (opts?.continuationToken) {
      conditions.push({
        _id: { $lt: new Types.ObjectId(opts.continuationToken) },
      });
    }

    const sessions = await Session.find({ $and: conditions })
      .sort({ _id: -1 })
      .limit(limit + 1)
      .select("-events");

    const hasMore = sessions.length > limit;
    const items = hasMore ? sessions.slice(0, limit) : sessions;
    const nextToken = hasMore ? items[items.length - 1]?._id.toString() : null;

    return {
      sessions: items.map((s) => ({
        id: s._id.toString(),
        title: s.title,
        agentType: s.agentType,
        projectPath: s.projectPath,
        eventCount: s.eventCount,
        uploadedBy: s.uploadedBy.toString(),
        createdAt: s.createdAt.toISOString(),
      })),
      hasMore,
      continuationToken: nextToken,
    };
  }
}

export default SessionService;
```

- [ ] **Step 3: Update `packages/services/src/index.ts`**

```typescript
export { default as AuthService } from "./auth-service";
export type { AuthServiceConfig } from "./auth-service";

export { default as SessionService } from "./session-service";
```

- [ ] **Step 4: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/packages/services && pnpm type-check`
Expected: no errors

- [ ] **Step 5: Commit**

```bash
git add packages/services/src/session-service/ packages/services/src/index.ts
git commit -m "feat: add SessionService with upload, list, CRUD, and dedup"
```

---

### Task 9: Comment Service

**Files:**
- Create: `packages/services/src/comment-service/models.ts`
- Create: `packages/services/src/comment-service/index.ts`
- Modify: `packages/services/src/index.ts`

- [ ] **Step 1: Create `packages/services/src/comment-service/models.ts`**

```typescript
import { z } from "zod";

export const createCommentPayload = z.object({
  sessionId: z.string().describe("session id"),
  authorId: z.string().describe("comment author user id"),
  body: z.string().min(1).describe("comment body in markdown"),
  parentId: z.string().optional().describe("parent comment id for replies"),
});

export type CreateCommentPayload = z.infer<typeof createCommentPayload>;

export const updateCommentPayload = z.object({
  body: z.string().min(1).describe("updated comment body"),
});

export type UpdateCommentPayload = z.infer<typeof updateCommentPayload>;
```

- [ ] **Step 2: Create `packages/services/src/comment-service/index.ts`**

```typescript
import { Comment } from "@cc-share/database";
import {
  createCommentPayload,
  CreateCommentPayload,
  updateCommentPayload,
  UpdateCommentPayload,
} from "./models";
import { Types } from "mongoose";

class CommentService {
  public async createComment(payload: CreateCommentPayload) {
    const input = await createCommentPayload.parseAsync(payload);

    // If replying, validate parent exists and is not itself a reply (1-level max)
    if (input.parentId) {
      const parent = await Comment.findOne({
        _id: new Types.ObjectId(input.parentId),
        sessionId: new Types.ObjectId(input.sessionId),
        isDeleted: { $ne: true },
      });
      if (!parent) throw new Error("Parent comment not found");
      if (parent.parentId) throw new Error("Cannot reply to a reply (1 level max)");
    }

    const comment = await Comment.create({
      sessionId: new Types.ObjectId(input.sessionId),
      authorId: new Types.ObjectId(input.authorId),
      body: input.body.trim(),
      parentId: input.parentId ? new Types.ObjectId(input.parentId) : undefined,
    });

    return {
      id: comment._id.toString(),
      sessionId: comment.sessionId.toString(),
      authorId: comment.authorId.toString(),
      body: comment.body,
      parentId: comment.parentId?.toString(),
      createdAt: comment.createdAt.toISOString(),
      updatedAt: comment.updatedAt.toISOString(),
    };
  }

  public async listComments(sessionId: string) {
    const comments = await Comment.find({
      $and: [
        { sessionId: new Types.ObjectId(sessionId) },
        { isDeleted: { $ne: true } },
      ],
    })
      .sort({ createdAt: 1 })
      .populate("authorId", "email name avatarUrl");

    return comments.map((c) => ({
      id: c._id.toString(),
      sessionId: c.sessionId.toString(),
      author: {
        id: (c.authorId as any)._id.toString(),
        email: (c.authorId as any).email,
        name: (c.authorId as any).name,
        avatarUrl: (c.authorId as any).avatarUrl,
      },
      body: c.body,
      parentId: c.parentId?.toString(),
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));
  }

  public async updateComment(commentId: string, userId: string, payload: UpdateCommentPayload) {
    const input = await updateCommentPayload.parseAsync(payload);

    const comment = await Comment.findOneAndUpdate(
      {
        $and: [
          { _id: new Types.ObjectId(commentId) },
          { authorId: new Types.ObjectId(userId) },
          { isDeleted: { $ne: true } },
        ],
      },
      { $set: { body: input.body.trim() } },
      { new: true },
    );

    if (!comment) throw new Error("Comment not found");

    return {
      id: comment._id.toString(),
      body: comment.body,
      updatedAt: comment.updatedAt.toISOString(),
    };
  }

  public async deleteComment(commentId: string, userId: string) {
    const comment = await Comment.findOneAndUpdate(
      {
        $and: [
          { _id: new Types.ObjectId(commentId) },
          { authorId: new Types.ObjectId(userId) },
        ],
      },
      { $set: { isDeleted: true } },
      { new: true },
    );

    if (!comment) throw new Error("Comment not found");
    return { deleted: true };
  }
}

export default CommentService;
```

- [ ] **Step 3: Update `packages/services/src/index.ts`**

```typescript
export { default as AuthService } from "./auth-service";
export type { AuthServiceConfig } from "./auth-service";

export { default as SessionService } from "./session-service";
export { default as CommentService } from "./comment-service";
```

- [ ] **Step 4: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/packages/services && pnpm type-check`
Expected: no errors

- [ ] **Step 5: Commit**

```bash
git add packages/services/src/comment-service/ packages/services/src/index.ts
git commit -m "feat: add CommentService with threading (1-level replies)"
```

---

### Task 10: Team Service

**Files:**
- Create: `packages/services/src/team-service/models.ts`
- Create: `packages/services/src/team-service/index.ts`
- Modify: `packages/services/src/index.ts`

- [ ] **Step 1: Create `packages/services/src/team-service/models.ts`**

```typescript
import { z } from "zod";

export const createTeamPayload = z.object({
  name: z.string().min(1).describe("team display name"),
  slug: z.string().min(1).regex(/^[a-z0-9-]+$/, "slug must be lowercase alphanumeric with dashes").describe("URL-safe identifier"),
  createdBy: z.string().describe("user id of creator"),
});

export type CreateTeamPayload = z.infer<typeof createTeamPayload>;

export const addTeamMemberPayload = z.object({
  teamId: z.string().describe("team id"),
  email: z.string().email().describe("email of user to invite"),
  role: z.enum(["admin", "member"]).default("member").describe("role to assign"),
});

export type AddTeamMemberPayload = z.infer<typeof addTeamMemberPayload>;

export const updateTeamMemberRolePayload = z.object({
  teamId: z.string().describe("team id"),
  userId: z.string().describe("user id to update"),
  role: z.enum(["admin", "member"]).describe("new role"),
});

export type UpdateTeamMemberRolePayload = z.infer<typeof updateTeamMemberRolePayload>;
```

- [ ] **Step 2: Create `packages/services/src/team-service/index.ts`**

```typescript
import { Team, TeamMember, User } from "@cc-share/database";
import {
  createTeamPayload,
  CreateTeamPayload,
  addTeamMemberPayload,
  AddTeamMemberPayload,
  updateTeamMemberRolePayload,
  UpdateTeamMemberRolePayload,
} from "./models";
import { Types } from "mongoose";

class TeamService {
  public async createTeam(payload: CreateTeamPayload) {
    const input = await createTeamPayload.parseAsync(payload);

    const existing = await Team.findOne({ slug: input.slug });
    if (existing) throw new Error("Team slug already taken");

    const team = await Team.create({
      name: input.name.trim(),
      slug: input.slug.toLowerCase().trim(),
      createdBy: new Types.ObjectId(input.createdBy),
    });

    // Add creator as owner
    await TeamMember.create({
      teamId: team._id,
      userId: new Types.ObjectId(input.createdBy),
      role: "owner",
    });

    return {
      id: team._id.toString(),
      name: team.name,
      slug: team.slug,
      createdBy: team.createdBy.toString(),
      createdAt: team.createdAt.toISOString(),
    };
  }

  public async listTeamsForUser(userId: string) {
    const memberships = await TeamMember.find({
      userId: new Types.ObjectId(userId),
    }).populate("teamId");

    return memberships.map((m) => ({
      id: (m.teamId as any)._id.toString(),
      name: (m.teamId as any).name,
      slug: (m.teamId as any).slug,
      role: m.role,
      createdAt: (m.teamId as any).createdAt.toISOString(),
    }));
  }

  public async addMember(requesterId: string, payload: AddTeamMemberPayload) {
    const input = await addTeamMemberPayload.parseAsync(payload);

    // Check requester is admin or owner
    await this.requireRole(input.teamId, requesterId, ["owner", "admin"]);

    // Find or create user by email
    let user = await User.findOne({ email: input.email.toLowerCase().trim() });
    if (!user) {
      user = await User.create({ email: input.email.toLowerCase().trim() });
    }

    // Check if already a member
    const existing = await TeamMember.findOne({
      $and: [
        { teamId: new Types.ObjectId(input.teamId) },
        { userId: user._id },
      ],
    });
    if (existing) throw new Error("User is already a team member");

    const member = await TeamMember.create({
      teamId: new Types.ObjectId(input.teamId),
      userId: user._id,
      role: input.role,
    });

    return {
      id: member._id.toString(),
      teamId: member.teamId.toString(),
      userId: member.userId.toString(),
      email: user.email,
      role: member.role,
    };
  }

  public async removeMember(requesterId: string, teamId: string, userId: string) {
    await this.requireRole(teamId, requesterId, ["owner", "admin"]);

    // Cannot remove the owner
    const target = await TeamMember.findOne({
      $and: [
        { teamId: new Types.ObjectId(teamId) },
        { userId: new Types.ObjectId(userId) },
      ],
    });
    if (!target) throw new Error("Member not found");
    if (target.role === "owner") throw new Error("Cannot remove the team owner");

    await TeamMember.deleteOne({ _id: target._id });
    return { removed: true };
  }

  public async updateMemberRole(requesterId: string, payload: UpdateTeamMemberRolePayload) {
    const input = await updateTeamMemberRolePayload.parseAsync(payload);

    // Only owner can change roles
    await this.requireRole(input.teamId, requesterId, ["owner"]);

    const member = await TeamMember.findOneAndUpdate(
      {
        $and: [
          { teamId: new Types.ObjectId(input.teamId) },
          { userId: new Types.ObjectId(input.userId) },
        ],
      },
      { $set: { role: input.role } },
      { new: true },
    );

    if (!member) throw new Error("Member not found");

    return {
      id: member._id.toString(),
      userId: member.userId.toString(),
      role: member.role,
    };
  }

  public async getTeamMembers(teamId: string) {
    const members = await TeamMember.find({
      teamId: new Types.ObjectId(teamId),
    }).populate("userId", "email name avatarUrl");

    return members.map((m) => ({
      id: m._id.toString(),
      user: {
        id: (m.userId as any)._id.toString(),
        email: (m.userId as any).email,
        name: (m.userId as any).name,
        avatarUrl: (m.userId as any).avatarUrl,
      },
      role: m.role,
      createdAt: m.createdAt.toISOString(),
    }));
  }

  private async requireRole(teamId: string, userId: string, roles: string[]) {
    const member = await TeamMember.findOne({
      $and: [
        { teamId: new Types.ObjectId(teamId) },
        { userId: new Types.ObjectId(userId) },
      ],
    });

    if (!member || !roles.includes(member.role)) {
      throw new Error("Insufficient permissions");
    }
  }
}

export default TeamService;
```

- [ ] **Step 3: Update `packages/services/src/index.ts`**

```typescript
export { default as AuthService } from "./auth-service";
export type { AuthServiceConfig } from "./auth-service";

export { default as SessionService } from "./session-service";
export { default as CommentService } from "./comment-service";
export { default as TeamService } from "./team-service";
```

- [ ] **Step 4: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/packages/services && pnpm type-check`
Expected: no errors

- [ ] **Step 5: Commit**

```bash
git add packages/services/src/team-service/ packages/services/src/index.ts
git commit -m "feat: add TeamService with RBAC, invites, and role management"
```

---

### Task 11: tRPC Package Setup + Auth Route

**Files:**
- Create: `packages/trpc/package.json`
- Create: `packages/trpc/tsconfig.json`
- Create: `packages/trpc/src/trpc.ts`
- Create: `packages/trpc/src/context.ts`
- Create: `packages/trpc/src/routes/auth/models.ts`
- Create: `packages/trpc/src/routes/auth/route.ts`
- Create: `packages/trpc/src/index.ts`

- [ ] **Step 1: Create `packages/trpc/package.json`**

```json
{
  "name": "@cc-share/trpc",
  "version": "1.0.0",
  "private": true,
  "main": "src/index.ts",
  "scripts": {
    "build": "tsc",
    "type-check": "tsc --noEmit"
  },
  "dependencies": {
    "@cc-share/database": "workspace:*",
    "@cc-share/services": "workspace:*",
    "@trpc/server": "^11.0.0",
    "zod": "^3.24.0"
  },
  "devDependencies": {
    "typescript": "^5.7.0"
  }
}
```

- [ ] **Step 2: Create `packages/trpc/tsconfig.json`**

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

- [ ] **Step 3: Create `packages/trpc/src/trpc.ts`**

```typescript
import { initTRPC, TRPCError } from "@trpc/server";
import type { TRPCContext } from "./context";

const t = initTRPC.context<TRPCContext>().create();

export const router = t.router;
export const publicProcedure = t.procedure;

export const authenticatedProcedure = t.procedure.use(async ({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Not authenticated" });
  }
  return next({
    ctx: {
      ...ctx,
      user: ctx.user, // Now guaranteed non-null
    },
  });
});
```

- [ ] **Step 4: Create `packages/trpc/src/context.ts`**

```typescript
import { AuthService, SessionService, CommentService, TeamService } from "@cc-share/services";
import type { AuthServiceConfig } from "@cc-share/services";

export interface TRPCContext {
  user: { id: string; email: string; name?: string; avatarUrl?: string } | null;
  services: {
    auth: AuthService;
    session: SessionService;
    comment: CommentService;
    team: TeamService;
  };
}

export function createServices(authConfig: AuthServiceConfig) {
  return {
    auth: new AuthService(authConfig),
    session: new SessionService(),
    comment: new CommentService(),
    team: new TeamService(),
  };
}

export async function createContext(opts: {
  authHeader?: string;
  services: ReturnType<typeof createServices>;
}): Promise<TRPCContext> {
  let user: TRPCContext["user"] = null;

  if (opts.authHeader) {
    const token = opts.authHeader.replace("Bearer ", "");
    user = await opts.services.auth.getUserFromToken(token);
  }

  return {
    user,
    services: opts.services,
  };
}
```

- [ ] **Step 5: Create `packages/trpc/src/routes/auth/models.ts`**

```typescript
import { z } from "zod";

export const sendMagicLinkInput = z.object({
  email: z.string().email().describe("user email address"),
});

export const sendMagicLinkOutput = z.object({
  sent: z.boolean(),
});

export const verifyMagicLinkInput = z.object({
  token: z.string().describe("magic link token"),
});

export const verifyMagicLinkOutput = z.object({
  token: z.string().describe("JWT auth token"),
  user: z.object({
    id: z.string(),
    email: z.string(),
    name: z.string().optional(),
  }),
});

export const meOutput = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string().optional(),
  avatarUrl: z.string().optional(),
});
```

- [ ] **Step 6: Create `packages/trpc/src/routes/auth/route.ts`**

```typescript
import { publicProcedure, authenticatedProcedure, router } from "../../trpc";
import {
  sendMagicLinkInput,
  sendMagicLinkOutput,
  verifyMagicLinkInput,
  verifyMagicLinkOutput,
  meOutput,
} from "./models";

export const authRouter = router({
  sendMagicLink: publicProcedure
    .input(sendMagicLinkInput)
    .output(sendMagicLinkOutput)
    .mutation(async ({ ctx, input }) => {
      return ctx.services.auth.sendMagicLink({ email: input.email });
    }),

  verifyMagicLink: publicProcedure
    .input(verifyMagicLinkInput)
    .output(verifyMagicLinkOutput)
    .mutation(async ({ ctx, input }) => {
      return ctx.services.auth.verifyMagicLink({ token: input.token });
    }),

  me: authenticatedProcedure
    .output(meOutput)
    .query(async ({ ctx }) => {
      return ctx.user;
    }),
});
```

- [ ] **Step 7: Create `packages/trpc/src/index.ts`** (initial — just auth)

```typescript
import { router } from "./trpc";
import { authRouter } from "./routes/auth/route";

export const appRouter = router({
  auth: authRouter,
});

export type AppRouter = typeof appRouter;

export { createContext, createServices } from "./context";
export type { TRPCContext } from "./context";
```

- [ ] **Step 8: Install dependencies + type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces && pnpm install && cd packages/trpc && pnpm type-check`
Expected: no errors

- [ ] **Step 9: Commit**

```bash
git add packages/trpc/
git commit -m "feat: add tRPC package with auth router (magic link + JWT)"
```

---

### Task 12: Session, Comment, Discover, and Team tRPC Routes

**Files:**
- Create: `packages/trpc/src/routes/session/models.ts`
- Create: `packages/trpc/src/routes/session/route.ts`
- Create: `packages/trpc/src/routes/comment/models.ts`
- Create: `packages/trpc/src/routes/comment/route.ts`
- Create: `packages/trpc/src/routes/discover/models.ts`
- Create: `packages/trpc/src/routes/discover/route.ts`
- Create: `packages/trpc/src/routes/team/models.ts`
- Create: `packages/trpc/src/routes/team/route.ts`
- Modify: `packages/trpc/src/index.ts`

- [ ] **Step 1: Create `packages/trpc/src/routes/session/models.ts`**

```typescript
import { z } from "zod";

const parsedToolSchema = z.object({
  name: z.string(),
  input: z.record(z.unknown()),
});

const parsedEventSchema = z.object({
  type: z.enum(["user", "assistant", "tool_call", "tool_result"]),
  text: z.string().optional(),
  tools: z.array(parsedToolSchema).optional(),
  outputs: z.array(z.string()).optional(),
  timestamp: z.string().optional(),
});

export const uploadSessionInput = z.object({
  title: z.string(),
  agentType: z.enum(["claude-code", "cursor", "codex", "gemini-cli", "other"]),
  projectPath: z.string().optional(),
  events: z.array(parsedEventSchema),
  visibility: z.enum(["public", "private", "unlisted"]).default("private"),
  checksum: z.string(),
  rawSize: z.number().optional(),
  teamId: z.string().optional(),
});

export const uploadSessionOutput = z.object({
  id: z.string(),
  duplicate: z.boolean(),
});

export const getSessionByIdInput = z.object({
  id: z.string(),
});

export const getSessionByIdOutput = z.object({
  id: z.string(),
  title: z.string(),
  agentType: z.string(),
  projectPath: z.string().optional(),
  eventCount: z.number(),
  events: z.array(parsedEventSchema),
  uploadedBy: z.string(),
  visibility: z.string(),
  checksum: z.string(),
  rawSize: z.number().optional(),
  teamId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const listSessionsInput = z.object({
  agentType: z.enum(["claude-code", "cursor", "codex", "gemini-cli", "other"]).optional(),
  visibility: z.enum(["public", "private", "unlisted"]).optional(),
  teamId: z.string().optional(),
  q: z.string().optional(),
  limit: z.number().min(1).max(100).default(10),
  continuationToken: z.string().optional(),
});

const sessionListItem = z.object({
  id: z.string(),
  title: z.string(),
  agentType: z.string(),
  projectPath: z.string().optional(),
  eventCount: z.number(),
  uploadedBy: z.string(),
  visibility: z.string(),
  teamId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const listSessionsOutput = z.object({
  sessions: z.array(sessionListItem),
  hasMore: z.boolean(),
  continuationToken: z.string().nullable(),
});

export const updateSessionInput = z.object({
  id: z.string(),
  title: z.string().optional(),
  visibility: z.enum(["public", "private", "unlisted"]).optional(),
});

export const updateSessionOutput = z.object({
  id: z.string(),
  title: z.string(),
  agentType: z.string(),
  visibility: z.string(),
  updatedAt: z.string(),
});

export const deleteSessionInput = z.object({
  id: z.string(),
});

export const deleteSessionOutput = z.object({
  deleted: z.boolean(),
});
```

- [ ] **Step 2: Create `packages/trpc/src/routes/session/route.ts`**

```typescript
import { authenticatedProcedure, publicProcedure, router } from "../../trpc";
import {
  uploadSessionInput,
  uploadSessionOutput,
  getSessionByIdInput,
  getSessionByIdOutput,
  listSessionsInput,
  listSessionsOutput,
  updateSessionInput,
  updateSessionOutput,
  deleteSessionInput,
  deleteSessionOutput,
} from "./models";

export const sessionRouter = router({
  upload: authenticatedProcedure
    .input(uploadSessionInput)
    .output(uploadSessionOutput)
    .mutation(async ({ ctx, input }) => {
      return ctx.services.session.uploadSession({
        ...input,
        uploadedBy: ctx.user.id,
      });
    }),

  getById: publicProcedure
    .input(getSessionByIdInput)
    .output(getSessionByIdOutput)
    .query(async ({ ctx, input }) => {
      return ctx.services.session.getSessionById(input.id, ctx.user?.id);
    }),

  list: authenticatedProcedure
    .input(listSessionsInput)
    .output(listSessionsOutput)
    .query(async ({ ctx, input }) => {
      return ctx.services.session.listSessions(ctx.user.id, {
        ...input,
        uploadedBy: ctx.user.id,
      });
    }),

  update: authenticatedProcedure
    .input(updateSessionInput)
    .output(updateSessionOutput)
    .mutation(async ({ ctx, input }) => {
      return ctx.services.session.updateSession(input.id, ctx.user.id, {
        title: input.title,
        visibility: input.visibility,
      });
    }),

  delete: authenticatedProcedure
    .input(deleteSessionInput)
    .output(deleteSessionOutput)
    .mutation(async ({ ctx, input }) => {
      return ctx.services.session.deleteSession(input.id, ctx.user.id);
    }),
});
```

- [ ] **Step 3: Create `packages/trpc/src/routes/comment/models.ts`**

```typescript
import { z } from "zod";

export const createCommentInput = z.object({
  sessionId: z.string(),
  body: z.string().min(1),
  parentId: z.string().optional(),
});

const commentAuthor = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string().optional(),
  avatarUrl: z.string().optional(),
});

export const createCommentOutput = z.object({
  id: z.string(),
  sessionId: z.string(),
  authorId: z.string(),
  body: z.string(),
  parentId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const listCommentsInput = z.object({
  sessionId: z.string(),
});

export const listCommentsOutput = z.array(
  z.object({
    id: z.string(),
    sessionId: z.string(),
    author: commentAuthor,
    body: z.string(),
    parentId: z.string().optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
  }),
);

export const updateCommentInput = z.object({
  id: z.string(),
  body: z.string().min(1),
});

export const updateCommentOutput = z.object({
  id: z.string(),
  body: z.string(),
  updatedAt: z.string(),
});

export const deleteCommentInput = z.object({
  id: z.string(),
});

export const deleteCommentOutput = z.object({
  deleted: z.boolean(),
});
```

- [ ] **Step 4: Create `packages/trpc/src/routes/comment/route.ts`**

```typescript
import { authenticatedProcedure, publicProcedure, router } from "../../trpc";
import {
  createCommentInput,
  createCommentOutput,
  listCommentsInput,
  listCommentsOutput,
  updateCommentInput,
  updateCommentOutput,
  deleteCommentInput,
  deleteCommentOutput,
} from "./models";

export const commentRouter = router({
  create: authenticatedProcedure
    .input(createCommentInput)
    .output(createCommentOutput)
    .mutation(async ({ ctx, input }) => {
      return ctx.services.comment.createComment({
        sessionId: input.sessionId,
        authorId: ctx.user.id,
        body: input.body,
        parentId: input.parentId,
      });
    }),

  list: publicProcedure
    .input(listCommentsInput)
    .output(listCommentsOutput)
    .query(async ({ ctx, input }) => {
      return ctx.services.comment.listComments(input.sessionId);
    }),

  update: authenticatedProcedure
    .input(updateCommentInput)
    .output(updateCommentOutput)
    .mutation(async ({ ctx, input }) => {
      return ctx.services.comment.updateComment(input.id, ctx.user.id, {
        body: input.body,
      });
    }),

  delete: authenticatedProcedure
    .input(deleteCommentInput)
    .output(deleteCommentOutput)
    .mutation(async ({ ctx, input }) => {
      return ctx.services.comment.deleteComment(input.id, ctx.user.id);
    }),
});
```

- [ ] **Step 5: Create `packages/trpc/src/routes/discover/models.ts`**

```typescript
import { z } from "zod";

export const recentInput = z.object({
  limit: z.number().min(1).max(100).default(20),
  continuationToken: z.string().optional(),
});

const publicSessionItem = z.object({
  id: z.string(),
  title: z.string(),
  agentType: z.string(),
  projectPath: z.string().optional(),
  eventCount: z.number(),
  uploadedBy: z.string(),
  createdAt: z.string(),
});

export const recentOutput = z.object({
  sessions: z.array(publicSessionItem),
  hasMore: z.boolean(),
  continuationToken: z.string().nullable(),
});

export const searchInput = z.object({
  q: z.string().min(1),
  limit: z.number().min(1).max(100).default(20),
  continuationToken: z.string().optional(),
});

export const searchOutput = z.object({
  sessions: z.array(publicSessionItem),
  hasMore: z.boolean(),
  continuationToken: z.string().nullable(),
});
```

- [ ] **Step 6: Create `packages/trpc/src/routes/discover/route.ts`**

```typescript
import { publicProcedure, router } from "../../trpc";
import {
  recentInput,
  recentOutput,
  searchInput,
  searchOutput,
} from "./models";

export const discoverRouter = router({
  recent: publicProcedure
    .input(recentInput)
    .output(recentOutput)
    .query(async ({ ctx, input }) => {
      return ctx.services.session.getRecentPublicSessions({
        limit: input.limit,
        continuationToken: input.continuationToken,
      });
    }),

  search: publicProcedure
    .input(searchInput)
    .output(searchOutput)
    .query(async ({ ctx, input }) => {
      return ctx.services.session.getRecentPublicSessions({
        limit: input.limit,
        continuationToken: input.continuationToken,
      });
    }),
});
```

- [ ] **Step 7: Create `packages/trpc/src/routes/team/models.ts`**

```typescript
import { z } from "zod";

export const createTeamInput = z.object({
  name: z.string().min(1),
  slug: z.string().min(1).regex(/^[a-z0-9-]+$/),
});

export const createTeamOutput = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  createdBy: z.string(),
  createdAt: z.string(),
});

export const listTeamsOutput = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    role: z.string(),
    createdAt: z.string(),
  }),
);

export const addMemberInput = z.object({
  teamId: z.string(),
  email: z.string().email(),
  role: z.enum(["admin", "member"]).default("member"),
});

export const addMemberOutput = z.object({
  id: z.string(),
  teamId: z.string(),
  userId: z.string(),
  email: z.string(),
  role: z.string(),
});

export const removeMemberInput = z.object({
  teamId: z.string(),
  userId: z.string(),
});

export const removeMemberOutput = z.object({
  removed: z.boolean(),
});

export const updateRoleInput = z.object({
  teamId: z.string(),
  userId: z.string(),
  role: z.enum(["admin", "member"]),
});

export const updateRoleOutput = z.object({
  id: z.string(),
  userId: z.string(),
  role: z.string(),
});

export const getTeamMembersInput = z.object({
  teamId: z.string(),
});

const teamMemberItem = z.object({
  id: z.string(),
  user: z.object({
    id: z.string(),
    email: z.string(),
    name: z.string().optional(),
    avatarUrl: z.string().optional(),
  }),
  role: z.string(),
  createdAt: z.string(),
});

export const getTeamMembersOutput = z.array(teamMemberItem);
```

- [ ] **Step 8: Create `packages/trpc/src/routes/team/route.ts`**

```typescript
import { authenticatedProcedure, router } from "../../trpc";
import {
  createTeamInput,
  createTeamOutput,
  listTeamsOutput,
  addMemberInput,
  addMemberOutput,
  removeMemberInput,
  removeMemberOutput,
  updateRoleInput,
  updateRoleOutput,
  getTeamMembersInput,
  getTeamMembersOutput,
} from "./models";

export const teamRouter = router({
  create: authenticatedProcedure
    .input(createTeamInput)
    .output(createTeamOutput)
    .mutation(async ({ ctx, input }) => {
      return ctx.services.team.createTeam({
        name: input.name,
        slug: input.slug,
        createdBy: ctx.user.id,
      });
    }),

  list: authenticatedProcedure
    .output(listTeamsOutput)
    .query(async ({ ctx }) => {
      return ctx.services.team.listTeamsForUser(ctx.user.id);
    }),

  addMember: authenticatedProcedure
    .input(addMemberInput)
    .output(addMemberOutput)
    .mutation(async ({ ctx, input }) => {
      return ctx.services.team.addMember(ctx.user.id, input);
    }),

  removeMember: authenticatedProcedure
    .input(removeMemberInput)
    .output(removeMemberOutput)
    .mutation(async ({ ctx, input }) => {
      return ctx.services.team.removeMember(ctx.user.id, input.teamId, input.userId);
    }),

  updateRole: authenticatedProcedure
    .input(updateRoleInput)
    .output(updateRoleOutput)
    .mutation(async ({ ctx, input }) => {
      return ctx.services.team.updateMemberRole(ctx.user.id, input);
    }),

  getMembers: authenticatedProcedure
    .input(getTeamMembersInput)
    .output(getTeamMembersOutput)
    .query(async ({ ctx, input }) => {
      return ctx.services.team.getTeamMembers(input.teamId);
    }),
});
```

- [ ] **Step 9: Update `packages/trpc/src/index.ts`** — register all routers

```typescript
import { router } from "./trpc";
import { authRouter } from "./routes/auth/route";
import { sessionRouter } from "./routes/session/route";
import { commentRouter } from "./routes/comment/route";
import { discoverRouter } from "./routes/discover/route";
import { teamRouter } from "./routes/team/route";

export const appRouter = router({
  auth: authRouter,
  session: sessionRouter,
  comment: commentRouter,
  discover: discoverRouter,
  team: teamRouter,
});

export type AppRouter = typeof appRouter;

export { createContext, createServices } from "./context";
export type { TRPCContext } from "./context";
```

- [ ] **Step 10: Type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces/packages/trpc && pnpm type-check`
Expected: no errors

- [ ] **Step 11: Commit**

```bash
git add packages/trpc/src/routes/ packages/trpc/src/index.ts
git commit -m "feat: add session, comment, discover, and team tRPC routes"
```

---

### Task 13: API App (Express Server)

**Files:**
- Create: `apps/api/package.json`
- Create: `apps/api/tsconfig.json`
- Create: `apps/api/src/index.ts`

- [ ] **Step 1: Create `apps/api/package.json`**

```json
{
  "name": "@cc-share/api",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js",
    "type-check": "tsc --noEmit"
  },
  "dependencies": {
    "@cc-share/database": "workspace:*",
    "@cc-share/services": "workspace:*",
    "@cc-share/trpc": "workspace:*",
    "@trpc/server": "^11.0.0",
    "cors": "^2.8.5",
    "dotenv": "^16.4.0",
    "express": "^4.21.0"
  },
  "devDependencies": {
    "@types/cors": "^2.8.0",
    "@types/express": "^4.17.0",
    "tsx": "^4.19.0",
    "typescript": "^5.7.0"
  }
}
```

- [ ] **Step 2: Create `apps/api/tsconfig.json`**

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

- [ ] **Step 3: Create `apps/api/src/index.ts`**

```typescript
import "dotenv/config";
import express from "express";
import cors from "cors";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { connectDatabase } from "@cc-share/database";
import { appRouter, createContext, createServices } from "@cc-share/trpc";

async function main() {
  const port = parseInt(process.env.PORT || "4000", 10);

  // Connect to MongoDB
  await connectDatabase(process.env.DATABASE_URL || "mongodb://localhost:27017/cc-share");

  // Initialize services
  const services = createServices({
    jwtSecret: process.env.JWT_SECRET || "dev-secret",
    magicLinkSecret: process.env.MAGIC_LINK_SECRET || "dev-magic-secret",
    baseUrl: process.env.BASE_URL || `http://localhost:${port}`,
    smtp: {
      host: process.env.SMTP_HOST || "localhost",
      port: parseInt(process.env.SMTP_PORT || "587", 10),
      user: process.env.SMTP_USER || "",
      pass: process.env.SMTP_PASS || "",
    },
  });

  const app = express();

  app.use(cors());
  app.use(express.json({ limit: "50mb" }));

  // Health check
  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // tRPC
  app.use(
    "/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext: async ({ req }) => {
        return createContext({
          authHeader: req.headers.authorization,
          services,
        });
      },
    }),
  );

  app.listen(port, () => {
    console.log(`[api] Server running on http://localhost:${port}`);
    console.log(`[api] tRPC endpoint: http://localhost:${port}/trpc`);
  });
}

main().catch(console.error);
```

- [ ] **Step 4: Install dependencies + type-check**

Run: `cd /Users/raghucs/2026-Projects/code-traces && pnpm install && cd apps/api && pnpm type-check`
Expected: no errors

- [ ] **Step 5: Copy `.env.example` to `.env` and verify the server starts**

Run: `cd /Users/raghucs/2026-Projects/code-traces && cp .env.example .env`

Then start the server:
Run: `cd /Users/raghucs/2026-Projects/code-traces && pnpm dev`
Expected: `[api] Server running on http://localhost:4000`

Test health endpoint:
Run: `curl http://localhost:4000/health`
Expected: `{"status":"ok"}`

Stop the server after verifying.

- [ ] **Step 6: Commit**

```bash
git add apps/api/
git commit -m "feat: add Express API server with tRPC adapter and health check"
```

---

## Summary

After completing all 13 tasks, you will have:
- A pnpm monorepo with `packages/database`, `packages/services`, `packages/trpc`, and `apps/api`
- 5 Mongoose models: User, Session, Comment, Team, TeamMember
- 4 services: AuthService, SessionService, CommentService, TeamService
- 5 tRPC routers: auth, session, comment, discover, team
- A running Express API server with all routes available at `/trpc`
- Magic link auth with JWT sessions
- Cursor-based pagination, text search, checksum dedup, soft deletes, RBAC for teams
