import { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import type {
  ApiKey,
  ApiKeyScope,
  AuditLogEntry,
  BillingChannel,
  BillingInterval,
  CreditLedgerEntry,
  CreditReason,
  Domain,
  McpConnection,
  OAuthClient,
  Page,
  PlanId,
  PublishedSnapshot,
  Story,
  StoryOrigin,
  User,
  Workspace,
  WorkspaceMember,
  WorkspaceRole,
} from '../core/types.ts';
import { CREDIT_COSTS, PRICING_PLANS } from '../core/pricing.ts';
import {
  buildAiGeneratedImageSvg,
  getAiImageModel,
  type WorkspaceMediaItem,
} from '../core/media.ts';
import { validatePage } from '../core/validation.ts';
import { renderStory } from '../core/render/engine.ts';
import {
  assembleGeneratedPage,
  buildSceneSection,
  ingestSourceInput,
  planScenes,
  type GenerationInput,
  type GenerationStage,
  type ScenePlan,
  type SourceDocument,
} from '../core/generation.ts';

const RESERVED_SLUGS = new Set([
  'www', 'api', 'app', 'admin', 'mcp', 'static', 'assets', 'cdn', 'oembed', 'widgets', 'tools', 'templates', 'vs', 'settings', 'login', 'signup',
]);

export type GenerationJob = {
  id: string;
  workspaceId: string;
  userId: string;
  storyId: string;
  idempotencyKey?: string;
  stage: GenerationStage;
  progressDone: number;
  progressTotal: number;
  reservedCredits: number;
  settledCredits: number;
  sourceDoc?: SourceDocument;
  scenePlan?: ScenePlan;
  builtSections: Page['sections'];
  error?: string;
  createdAt: string;
  updatedAt: string;
};

export type FormSubmission = {
  id: string;
  storyId: string;
  workspaceId: string;
  name: string;
  email: string;
  message: string;
  createdAt: string;
};

export class AppStore {
  public db: DatabaseSync;
  private secret: string;

  constructor(dbPath = ':memory:', secret = process.env.SESSION_SECRET || 'scrollcraft-dev-secret-change-in-prod') {
    this.db = new DatabaseSync(dbPath);
    this.secret = secret;
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        password_hash TEXT,
        email_verified INTEGER NOT NULL DEFAULT 0,
        two_factor_enabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS workspaces (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        owner_id TEXT NOT NULL,
        plan_id TEXT NOT NULL,
        billing_interval TEXT NOT NULL,
        billing_channel TEXT NOT NULL,
        shopify_shop_domain TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS workspace_members (
        workspace_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL,
        joined_at TEXT NOT NULL,
        PRIMARY KEY (workspace_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS credit_ledger (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        story_id TEXT,
        job_id TEXT,
        idempotency_key TEXT,
        reason TEXT NOT NULL,
        amount INTEGER NOT NULL,
        balance_after INTEGER NOT NULL,
        metadata_json TEXT,
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_ledger_idem ON credit_ledger(workspace_id, idempotency_key, reason) WHERE idempotency_key IS NOT NULL;
      CREATE TABLE IF NOT EXISTS stories (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        created_by_user_id TEXT NOT NULL,
        origin TEXT NOT NULL,
        status TEXT NOT NULL,
        slug TEXT UNIQUE,
        custom_domain TEXT,
        page_json TEXT NOT NULL,
        published_snapshot_json TEXT,
        version_history_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS domains (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        story_id TEXT,
        hostname TEXT UNIQUE NOT NULL,
        cname_target TEXT NOT NULL,
        txt_record_name TEXT NOT NULL,
        txt_record_value TEXT NOT NULL,
        status TEXT NOT NULL,
        tls_provisioned INTEGER NOT NULL DEFAULT 0,
        last_checked_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS api_keys (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        prefix TEXT NOT NULL,
        key_hash TEXT UNIQUE NOT NULL,
        scopes_json TEXT NOT NULL,
        last_used_at TEXT,
        revoked_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS oauth_clients (
        client_id TEXT PRIMARY KEY,
        client_name TEXT NOT NULL,
        redirect_uris_json TEXT NOT NULL,
        scopes_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS oauth_codes (
        code TEXT PRIMARY KEY,
        client_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        redirect_uri TEXT NOT NULL,
        code_challenge TEXT NOT NULL,
        scopes_json TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS oauth_tokens (
        token_hash TEXT PRIMARY KEY,
        refresh_token_hash TEXT UNIQUE NOT NULL,
        connection_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        scopes_json TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        revoked_at TEXT
      );
      CREATE TABLE IF NOT EXISTS mcp_connections (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        client_id TEXT NOT NULL,
        client_name TEXT NOT NULL,
        scopes_json TEXT NOT NULL,
        last_used_at TEXT,
        revoked_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS generation_jobs (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        story_id TEXT NOT NULL,
        idempotency_key TEXT,
        stage TEXT NOT NULL,
        progress_done INTEGER NOT NULL,
        progress_total INTEGER NOT NULL,
        reserved_credits INTEGER NOT NULL,
        settled_credits INTEGER NOT NULL,
        source_doc_json TEXT,
        scene_plan_json TEXT,
        built_sections_json TEXT NOT NULL,
        error TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_idem ON generation_jobs(workspace_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
      CREATE TABLE IF NOT EXISTS form_submissions (
        id TEXT PRIMARY KEY,
        story_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        actor_user_id TEXT NOT NULL,
        actor_via TEXT NOT NULL,
        action TEXT NOT NULL,
        target_id TEXT NOT NULL,
        metadata_json TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS workspace_media (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        source TEXT NOT NULL,
        title TEXT NOT NULL,
        prompt TEXT,
        model_id TEXT,
        credits_spent INTEGER NOT NULL DEFAULT 0,
        mime_type TEXT NOT NULL,
        data_uri TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_workspace_media_ws ON workspace_media(workspace_id, created_at DESC);
    `);
  }

  private now(): string {
    return new Date().toISOString();
  }

  public hashSecret(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }

  public hashPassword(password: string): string {
    const salt = randomBytes(16).toString('hex');
    const derived = scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  public verifyPassword(password: string, stored: string): boolean {
    const [salt, hex] = stored.split(':');
    if (!salt || !hex) return false;
    const derived = scryptSync(password, salt, 64);
    const expected = Buffer.from(hex, 'hex');
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  }

  public signSessionToken(userId: string, workspaceId: string): string {
    const payload = Buffer.from(
      JSON.stringify({ uid: userId, wid: workspaceId, exp: Date.now() + 7 * 86400_000 }),
      'utf8',
    ).toString('base64url');
    const sig = createHmac('sha256', this.secret).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  public verifySessionToken(token: string): { userId: string; workspaceId: string } | null {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = createHmac('sha256', this.secret).update(payload).digest('base64url');
    if (sig !== expected) return null;
    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        uid: string;
        wid: string;
        exp: number;
      };
      if (Date.now() > parsed.exp) return null;
      return { userId: parsed.uid, workspaceId: parsed.wid };
    } catch {
      return null;
    }
  }

  // ── USERS & WORKSPACES ──────────────────────────────────────────────────────
  public createUserWithWorkspace(params: {
    email: string;
    name: string;
    password?: string;
    planId?: PlanId;
    emailVerified?: boolean;
  }): { user: User; workspace: Workspace } {
    const now = this.now();
    const userId = `usr_${randomUUID().slice(0, 12)}`;
    const workspaceId = `ws_${randomUUID().slice(0, 12)}`;
    const planId: PlanId = params.planId ?? 'free';
    const passwordHash = params.password ? this.hashPassword(params.password) : null;

    this.db
      .prepare('INSERT INTO users (id, email, name, password_hash, email_verified, two_factor_enabled, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)')
      .run(userId, params.email.toLowerCase().trim(), params.name, passwordHash, params.emailVerified ? 1 : 0, now);

    this.db
      .prepare('INSERT INTO workspaces (id, name, owner_id, plan_id, billing_interval, billing_channel, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(workspaceId, `${params.name}'s Workspace`, userId, planId, 'yearly', 'stripe', now);

    this.db
      .prepare('INSERT INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)')
      .run(workspaceId, userId, 'owner', now);

    const initialCredits =
      planId === 'free'
        ? PRICING_PLANS.free.oneTimeCredits ?? 50
        : PRICING_PLANS[planId].creditsPerMonth;

    this.appendLedger({
      workspaceId,
      userId,
      reason: planId === 'free' ? 'signup_grant' : 'monthly_grant',
      amount: initialCredits,
      idempotencyKey: `init_${workspaceId}`,
    });

    return {
      user: this.getUserById(userId)!,
      workspace: this.getWorkspaceById(workspaceId)!,
    };
  }

  public getUserById(id: string): User | null {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      email: String(row.email),
      name: String(row.name),
      emailVerified: Boolean(row.email_verified),
      twoFactorEnabled: Boolean(row.two_factor_enabled),
      createdAt: String(row.created_at),
    };
  }

  public getUserByEmail(email: string): (User & { passwordHash: string | null }) | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email.toLowerCase().trim()) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      email: String(row.email),
      name: String(row.name),
      passwordHash: row.password_hash ? String(row.password_hash) : null,
      emailVerified: Boolean(row.email_verified),
      twoFactorEnabled: Boolean(row.two_factor_enabled),
      createdAt: String(row.created_at),
    };
  }

  public getWorkspaceById(id: string): Workspace | null {
    const row = this.db.prepare('SELECT * FROM workspaces WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      name: String(row.name),
      ownerId: String(row.owner_id),
      planId: String(row.plan_id) as PlanId,
      billingInterval: String(row.billing_interval) as BillingInterval,
      billingChannel: String(row.billing_channel) as BillingChannel,
      shopifyShopDomain: row.shopify_shop_domain ? String(row.shopify_shop_domain) : undefined,
      createdAt: String(row.created_at),
    };
  }

  public getPrimaryWorkspaceForUser(userId: string): Workspace | null {
    const row = this.db
      .prepare('SELECT w.* FROM workspaces w JOIN workspace_members m ON w.id = m.workspace_id WHERE m.user_id = ? LIMIT 1')
      .get(userId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return this.getWorkspaceById(String(row.id));
  }

  public listWorkspaceMembers(workspaceId: string): Array<WorkspaceMember & { email: string; name: string }> {
    const rows = this.db
      .prepare('SELECT m.*, u.email, u.name FROM workspace_members m JOIN users u ON m.user_id = u.id WHERE m.workspace_id = ?')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      workspaceId: String(r.workspace_id),
      userId: String(r.user_id),
      role: String(r.role) as WorkspaceRole,
      joinedAt: String(r.joined_at),
      email: String(r.email),
      name: String(r.name),
    }));
  }

  public addWorkspaceMember(
    workspaceId: string,
    actorUserId: string,
    email: string,
    name: string,
    role: WorkspaceRole,
  ): WorkspaceMember {
    const ws = this.getWorkspaceById(workspaceId);
    if (!ws) throw new Error('Workspace not found');
    if (ws.planId === 'free') {
      throw new Error('TEAM_PRO_REQUIRED: Shared workspaces and team members require a Pro plan.');
    }
    let user = this.getUserByEmail(email);
    if (!user) {
      const created = this.createUserWithWorkspace({ email, name, planId: 'free' });
      user = { ...created.user, passwordHash: null };
    }
    const now = this.now();
    this.db
      .prepare('INSERT OR REPLACE INTO workspace_members (workspace_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)')
      .run(workspaceId, user.id, role, now);
    this.recordAudit(workspaceId, actorUserId, 'web', 'member.add', user.id, { email, role });
    return { workspaceId, userId: user.id, role, joinedAt: now };
  }

  public removeWorkspaceMember(workspaceId: string, actorUserId: string, targetUserId: string): void {
    const ws = this.getWorkspaceById(workspaceId);
    if (ws?.ownerId === targetUserId) throw new Error('Cannot remove workspace owner');
    this.db.prepare('DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?').run(workspaceId, targetUserId);
    this.recordAudit(workspaceId, actorUserId, 'web', 'member.remove', targetUserId);
  }

  public upgradeWorkspacePlan(
    workspaceId: string,
    actorUserId: string,
    planId: PlanId,
    interval: BillingInterval,
    channel: BillingChannel = 'stripe',
    shopifyShopDomain?: string,
  ): Workspace {
    const ws = this.getWorkspaceById(workspaceId);
    if (!ws) throw new Error('Workspace not found');
    this.db
      .prepare('UPDATE workspaces SET plan_id = ?, billing_interval = ?, billing_channel = ?, shopify_shop_domain = ? WHERE id = ?')
      .run(planId, interval, channel, shopifyShopDomain ?? null, workspaceId);

    if (planId !== 'free') {
      const grant = PRICING_PLANS[planId].creditsPerMonth;
      this.appendLedger({
        workspaceId,
        userId: actorUserId,
        reason: 'monthly_grant',
        amount: grant,
        metadata: { planId, interval, channel },
      });
    }
    return this.getWorkspaceById(workspaceId)!;
  }

  // ── IMMUTABLE CREDIT LEDGER ─────────────────────────────────────────────────
  public getCreditBalance(workspaceId: string): number {
    const row = this.db
      .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM credit_ledger WHERE workspace_id = ?')
      .get(workspaceId) as { total: number };
    return Number(row.total);
  }

  public listCreditLedger(workspaceId: string): CreditLedgerEntry[] {
    const rows = this.db
      .prepare('SELECT * FROM credit_ledger WHERE workspace_id = ? ORDER BY rowid DESC LIMIT 100')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      userId: String(r.user_id),
      storyId: r.story_id ? String(r.story_id) : undefined,
      jobId: r.job_id ? String(r.job_id) : undefined,
      idempotencyKey: r.idempotency_key ? String(r.idempotency_key) : undefined,
      reason: String(r.reason) as CreditReason,
      amount: Number(r.amount),
      balanceAfter: Number(r.balance_after),
      metadata: r.metadata_json ? (JSON.parse(String(r.metadata_json)) as Record<string, unknown>) : undefined,
      createdAt: String(r.created_at),
    }));
  }

  public reconcileLedger(workspaceId: string): { sumAmount: number; latestBalanceAfter: number; matched: boolean } {
    const sumRow = this.db
      .prepare('SELECT COALESCE(SUM(amount), 0) AS s FROM credit_ledger WHERE workspace_id = ?')
      .get(workspaceId) as { s: number };
    const latestRow = this.db
      .prepare('SELECT balance_after FROM credit_ledger WHERE workspace_id = ? ORDER BY rowid DESC LIMIT 1')
      .get(workspaceId) as { balance_after: number } | undefined;
    const sumAmount = Number(sumRow.s);
    const latestBalanceAfter = latestRow ? Number(latestRow.balance_after) : 0;
    return { sumAmount, latestBalanceAfter, matched: sumAmount === latestBalanceAfter };
  }

  public appendLedger(params: {
    workspaceId: string;
    userId: string;
    reason: CreditReason;
    amount: number;
    storyId?: string;
    jobId?: string;
    idempotencyKey?: string;
    metadata?: Record<string, unknown>;
  }): CreditLedgerEntry {
    if (params.idempotencyKey) {
      const existing = this.db
        .prepare('SELECT * FROM credit_ledger WHERE workspace_id = ? AND idempotency_key = ? AND reason = ?')
        .get(params.workspaceId, params.idempotencyKey, params.reason) as Record<string, unknown> | undefined;
      if (existing) {
        return {
          id: String(existing.id),
          workspaceId: String(existing.workspace_id),
          userId: String(existing.user_id),
          reason: String(existing.reason) as CreditReason,
          amount: Number(existing.amount),
          balanceAfter: Number(existing.balance_after),
          createdAt: String(existing.created_at),
        };
      }
    }

    const current = this.getCreditBalance(params.workspaceId);
    const nextBalance = current + params.amount;
    if (nextBalance < 0) {
      const needed = Math.abs(nextBalance);
      throw new Error(`INSUFFICIENT_CREDITS: Need ${needed} more credits.`);
    }

    const id = `led_${randomUUID().slice(0, 12)}`;
    const now = this.now();
    this.db
      .prepare(
        `INSERT INTO credit_ledger (id, workspace_id, user_id, story_id, job_id, idempotency_key, reason, amount, balance_after, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        params.workspaceId,
        params.userId,
        params.storyId ?? null,
        params.jobId ?? null,
        params.idempotencyKey ?? null,
        params.reason,
        params.amount,
        nextBalance,
        params.metadata ? JSON.stringify(params.metadata) : null,
        now,
      );

    return {
      id,
      workspaceId: params.workspaceId,
      userId: params.userId,
      storyId: params.storyId,
      jobId: params.jobId,
      idempotencyKey: params.idempotencyKey,
      reason: params.reason,
      amount: params.amount,
      balanceAfter: nextBalance,
      metadata: params.metadata,
      createdAt: now,
    };
  }

  // ── STORIES & PUBLISHING ────────────────────────────────────────────────────
  private rowToStory(r: Record<string, unknown>): Story {
    return {
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      createdByUserId: String(r.created_by_user_id),
      origin: String(r.origin) as StoryOrigin,
      status: String(r.status) as Story['status'],
      slug: r.slug ? String(r.slug) : undefined,
      customDomain: r.custom_domain ? String(r.custom_domain) : undefined,
      page: JSON.parse(String(r.page_json)) as Page,
      publishedSnapshot: r.published_snapshot_json
        ? (JSON.parse(String(r.published_snapshot_json)) as PublishedSnapshot)
        : undefined,
      versionHistory: JSON.parse(String(r.version_history_json)) as Story['versionHistory'],
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  public createStory(params: {
    workspaceId: string;
    userId: string;
    origin: StoryOrigin;
    page: Page;
    status?: Story['status'];
  }): Story {
    const check = validatePage(params.page, {
      mcpOnly: params.origin === 'mcp_create_story',
      mergeDefaults: true,
    });
    if (!check.ok) {
      throw new Error(`INVALID_PAGE:${check.issues[0].field}:${check.issues[0].message}`);
    }
    const id = `sty_${randomUUID().slice(0, 12)}`;
    const now = this.now();
    const initialCheckpoint = {
      id: `chk_${randomUUID().slice(0, 8)}`,
      label: 'Initial draft',
      createdAt: now,
      createdByUserId: params.userId,
      page: check.value,
    };

    this.db
      .prepare(
        `INSERT INTO stories (id, workspace_id, created_by_user_id, origin, status, page_json, version_history_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        params.workspaceId,
        params.userId,
        params.origin,
        params.status ?? 'draft',
        JSON.stringify(check.value),
        JSON.stringify([initialCheckpoint]),
        now,
        now,
      );
    return this.getStoryById(id)!;
  }

  public getStoryById(id: string): Story | null {
    const row = this.db.prepare('SELECT * FROM stories WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.rowToStory(row) : null;
  }

  public getStoryBySlug(slug: string): Story | null {
    const row = this.db
      .prepare('SELECT * FROM stories WHERE slug = ? AND status = ?')
      .get(slug.toLowerCase(), 'published') as Record<string, unknown> | undefined;
    return row ? this.rowToStory(row) : null;
  }

  public listStories(workspaceId: string, publishedOnly = false): Story[] {
    const sql = publishedOnly
      ? 'SELECT * FROM stories WHERE workspace_id = ? AND status = ? ORDER BY updated_at DESC'
      : 'SELECT * FROM stories WHERE workspace_id = ? ORDER BY updated_at DESC';
    const rows = (publishedOnly
      ? this.db.prepare(sql).all(workspaceId, 'published')
      : this.db.prepare(sql).all(workspaceId)) as Array<Record<string, unknown>>;
    return rows.map((r) => this.rowToStory(r));
  }

  public updateStory(params: {
    storyId: string;
    userId: string;
    page: Page;
    viaMcp?: boolean;
    checkpointLabel?: string;
  }): Story {
    const existing = this.getStoryById(params.storyId);
    if (!existing) throw new Error('STORY_NOT_FOUND');

    // Enforce Recon Notes MCP boundary: update_story ONLY edits pages created via create_story
    if (params.viaMcp && existing.origin !== 'mcp_create_story') {
      throw new Error(
        'MCP_ORIGIN_FORBIDDEN: update_story can only modify stories created via MCP create_story, not visual editor stories.',
      );
    }

    const check = validatePage(params.page, { mcpOnly: Boolean(params.viaMcp), mergeDefaults: true });
    if (!check.ok) {
      throw new Error(`INVALID_PAGE:${check.issues[0].field}:${check.issues[0].message}`);
    }

    const now = this.now();
    const history = [...existing.versionHistory];
    if (params.checkpointLabel) {
      history.unshift({
        id: `chk_${randomUUID().slice(0, 8)}`,
        label: params.checkpointLabel,
        createdAt: now,
        createdByUserId: params.userId,
        page: check.value,
      });
    }

    this.db
      .prepare('UPDATE stories SET page_json = ?, version_history_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(check.value), JSON.stringify(history.slice(0, 30)), now, params.storyId);

    return this.getStoryById(params.storyId)!;
  }

  public publishStory(params: {
    storyId: string;
    userId: string;
    actorVia: 'web' | 'api_key' | 'mcp_oauth';
    slug?: string;
    pageTitle?: string;
    pageDescription?: string;
    baseUrl?: string;
  }): Story {
    const story = this.getStoryById(params.storyId);
    if (!story) throw new Error('STORY_NOT_FOUND');
    const ws = this.getWorkspaceById(story.workspaceId)!;
    const plan = PRICING_PLANS[ws.planId];

    // Quota check: free plan allows 1 live published story (re-publishing the same story is allowed)
    if (plan.maxPublishedStories !== null && story.status !== 'published') {
      const liveStories = this.listStories(story.workspaceId, true);
      if (liveStories.length >= plan.maxPublishedStories) {
        throw new Error(
          `FREE_SLOT_LIMIT: Free plan allows ${plan.maxPublishedStories} published story (${liveStories[0].slug}). Unpublish it first to free your live slot or upgrade to Pro.`,
        );
      }
    }

    const rawSlug = (
      params.slug ||
      story.slug ||
      story.page.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') ||
      story.id
    )
      .toLowerCase()
      .slice(0, 48);

    if (rawSlug.length < 3 || !/^[a-z0-9-]+$/.test(rawSlug)) {
      throw new Error('INVALID_SLUG: Slug must be 3-48 lowercase alphanumeric characters or hyphens.');
    }
    if (RESERVED_SLUGS.has(rawSlug)) {
      throw new Error(`RESERVED_SLUG: "${rawSlug}" is reserved.`);
    }

    const slugOwner = this.db
      .prepare('SELECT id FROM stories WHERE slug = ? AND id != ?')
      .get(rawSlug, story.id) as { id: string } | undefined;
    if (slugOwner) {
      throw new Error(`SLUG_TAKEN: "${rawSlug}" is already in use.`);
    }

    const pageSnapshot: Page = structuredClone(story.page);
    if (params.pageTitle) pageSnapshot.title = params.pageTitle;
    if (params.pageDescription) pageSnapshot.description = params.pageDescription;

    const base = params.baseUrl || 'https://scrollcraft.app';
    const canonicalUrl = `${base}/s/${rawSlug}`;
    const oEmbedUrl = `${base}/oembed?url=${encodeURIComponent(canonicalUrl)}`;
    const html = renderStory(pageSnapshot, {
      storyId: story.id,
      watermark: !plan.watermarkRemoved,
      canonicalUrl,
      oEmbedUrl,
    });

    const snapshot: PublishedSnapshot = {
      version: (story.publishedSnapshot?.version ?? 0) + 1,
      publishedAt: this.now(),
      slug: rawSlug,
      pageTitle: pageSnapshot.title,
      pageDescription: pageSnapshot.description || `${pageSnapshot.title} — interactive story`,
      html,
      assetManifest: [],
      pageSnapshot,
    };

    const now = this.now();
    this.db
      .prepare('UPDATE stories SET status = ?, slug = ?, published_snapshot_json = ?, updated_at = ? WHERE id = ?')
      .run('published', rawSlug, JSON.stringify(snapshot), now, story.id);

    this.recordAudit(story.workspaceId, params.userId, params.actorVia, 'story.publish', story.id, { slug: rawSlug });
    return this.getStoryById(story.id)!;
  }

  public unpublishStory(storyId: string, userId: string, actorVia: 'web' | 'api_key' | 'mcp_oauth'): Story {
    const story = this.getStoryById(storyId);
    if (!story) throw new Error('STORY_NOT_FOUND');
    const now = this.now();
    this.db
      .prepare('UPDATE stories SET status = ?, updated_at = ? WHERE id = ?')
      .run('unpublished', now, storyId);
    this.recordAudit(story.workspaceId, userId, actorVia, 'story.unpublish', storyId, { slug: story.slug });
    return this.getStoryById(storyId)!;
  }

  // ── CUSTOM DOMAINS ──────────────────────────────────────────────────────────
  public addCustomDomain(workspaceId: string, userId: string, hostname: string, storyId?: string): Domain {
    const ws = this.getWorkspaceById(workspaceId)!;
    if (!PRICING_PLANS[ws.planId].customDomain) {
      throw new Error('PRO_REQUIRED: Custom domains require a Pro plan.');
    }
    const clean = hostname.trim().toLowerCase();
    const id = `dom_${randomUUID().slice(0, 10)}`;
    const now = this.now();
    const txtVal = `sc-verify=${randomBytes(8).toString('hex')}`;
    this.db
      .prepare(
        `INSERT INTO domains (id, workspace_id, story_id, hostname, cname_target, txt_record_name, txt_record_value, status, tls_provisioned, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?)`,
      )
      .run(id, workspaceId, storyId ?? null, clean, 'edge.scrollcraft.app', `_scrollcraft.${clean}`, txtVal, now);
    this.recordAudit(workspaceId, userId, 'web', 'domain.add', id, { hostname: clean });
    return this.getDomainById(id)!;
  }

  public getDomainById(id: string): Domain | null {
    const r = this.db.prepare('SELECT * FROM domains WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      storyId: r.story_id ? String(r.story_id) : undefined,
      hostname: String(r.hostname),
      cnameTarget: String(r.cname_target),
      txtRecordName: String(r.txt_record_name),
      txtRecordValue: String(r.txt_record_value),
      status: String(r.status) as Domain['status'],
      tlsProvisioned: Boolean(r.tls_provisioned),
      lastCheckedAt: r.last_checked_at ? String(r.last_checked_at) : undefined,
      createdAt: String(r.created_at),
    };
  }

  public listDomains(workspaceId: string): Domain[] {
    const rows = this.db.prepare('SELECT * FROM domains WHERE workspace_id = ?').all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.getDomainById(String(r.id))!);
  }

  public verifyDomain(domainId: string, userId: string, simulateSuccess = true): Domain {
    const d = this.getDomainById(domainId);
    if (!d) throw new Error('Domain not found');
    const now = this.now();
    const status = simulateSuccess ? 'verified' : 'failed';
    this.db
      .prepare('UPDATE domains SET status = ?, tls_provisioned = ?, last_checked_at = ? WHERE id = ?')
      .run(status, simulateSuccess ? 1 : 0, now, domainId);
    this.recordAudit(d.workspaceId, userId, 'web', 'domain.verify', domainId, { status });
    return this.getDomainById(domainId)!;
  }

  public removeDomain(domainId: string, userId: string): void {
    const d = this.getDomainById(domainId);
    if (!d) return;
    this.db.prepare('DELETE FROM domains WHERE id = ?').run(domainId);
    this.recordAudit(d.workspaceId, userId, 'web', 'domain.remove', domainId, { hostname: d.hostname });
  }

  // ── FORM SUBMISSIONS ────────────────────────────────────────────────────────
  public submitStoryForm(storyId: string, name: string, email: string, message: string): FormSubmission {
    const story = this.getStoryById(storyId);
    if (!story || story.status !== 'published') {
      throw new Error('STORY_NOT_PUBLISHED: Form submissions require a published story.');
    }
    const id = `sub_${randomUUID().slice(0, 12)}`;
    const now = this.now();
    this.db
      .prepare('INSERT INTO form_submissions (id, story_id, workspace_id, name, email, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, storyId, story.workspaceId, name.slice(0, 120), email.slice(0, 180), message.slice(0, 2000), now);
    return { id, storyId, workspaceId: story.workspaceId, name, email, message, createdAt: now };
  }

  public listFormSubmissions(storyId: string): FormSubmission[] {
    const rows = this.db
      .prepare('SELECT * FROM form_submissions WHERE story_id = ? ORDER BY created_at DESC')
      .all(storyId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      storyId: String(r.story_id),
      workspaceId: String(r.workspace_id),
      name: String(r.name),
      email: String(r.email),
      message: String(r.message),
      createdAt: String(r.created_at),
    }));
  }

  // ── API KEYS & MCP OAUTH ────────────────────────────────────────────────────
  public createApiKey(
    workspaceId: string,
    userId: string,
    name: string,
    scopes: ApiKeyScope[],
  ): { rawKey: string; apiKey: ApiKey } {
    const rawKey = `stl_${randomBytes(20).toString('hex')}`;
    const keyHash = this.hashSecret(rawKey);
    const id = `key_${randomUUID().slice(0, 10)}`;
    const now = this.now();
    const prefix = rawKey.slice(0, 12);
    this.db
      .prepare(
        'INSERT INTO api_keys (id, workspace_id, user_id, name, prefix, key_hash, scopes_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(id, workspaceId, userId, name, prefix, keyHash, JSON.stringify(scopes), now);
    this.recordAudit(workspaceId, userId, 'web', 'api_key.create', id, { name, scopes });
    return {
      rawKey,
      apiKey: { id, workspaceId, userId, name, prefix, keyHash, scopes, createdAt: now },
    };
  }

  public resolveApiKey(rawKey: string): { apiKey: ApiKey; user: User; workspace: Workspace } | null {
    const keyHash = this.hashSecret(rawKey);
    const r = this.db
      .prepare('SELECT * FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL')
      .get(keyHash) as Record<string, unknown> | undefined;
    if (!r) return null;
    this.db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(this.now(), String(r.id));
    const user = this.getUserById(String(r.user_id));
    const workspace = this.getWorkspaceById(String(r.workspace_id));
    if (!user || !workspace) return null;
    return {
      apiKey: {
        id: String(r.id),
        workspaceId: String(r.workspace_id),
        userId: String(r.user_id),
        name: String(r.name),
        prefix: String(r.prefix),
        keyHash: String(r.key_hash),
        scopes: JSON.parse(String(r.scopes_json)) as ApiKeyScope[],
        lastUsedAt: this.now(),
        createdAt: String(r.created_at),
      },
      user,
      workspace,
    };
  }

  public listApiKeys(workspaceId: string): ApiKey[] {
    const rows = this.db.prepare('SELECT * FROM api_keys WHERE workspace_id = ? ORDER BY created_at DESC').all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      userId: String(r.user_id),
      name: String(r.name),
      prefix: String(r.prefix),
      keyHash: String(r.key_hash),
      scopes: JSON.parse(String(r.scopes_json)) as ApiKeyScope[],
      lastUsedAt: r.last_used_at ? String(r.last_used_at) : undefined,
      revokedAt: r.revoked_at ? String(r.revoked_at) : undefined,
      createdAt: String(r.created_at),
    }));
  }

  public revokeApiKey(keyId: string, workspaceId: string, userId: string): void {
    const now = this.now();
    this.db.prepare('UPDATE api_keys SET revoked_at = ? WHERE id = ? AND workspace_id = ?').run(now, keyId, workspaceId);
    this.recordAudit(workspaceId, userId, 'web', 'api_key.revoke', keyId);
  }

  public registerOAuthClient(clientName: string, redirectUris: string[], scopes: ApiKeyScope[]): OAuthClient {
    const clientId = `mcp_cli_${randomUUID().slice(0, 12)}`;
    const now = this.now();
    this.db
      .prepare('INSERT INTO oauth_clients (client_id, client_name, redirect_uris_json, scopes_json, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(clientId, clientName, JSON.stringify(redirectUris), JSON.stringify(scopes), now);
    return { clientId, clientName, redirectUris, scopes, createdAt: now };
  }

  public getOAuthClient(clientId: string): OAuthClient | null {
    const r = this.db.prepare('SELECT * FROM oauth_clients WHERE client_id = ?').get(clientId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      clientId: String(r.client_id),
      clientName: String(r.client_name),
      redirectUris: JSON.parse(String(r.redirect_uris_json)) as string[],
      scopes: JSON.parse(String(r.scopes_json)) as ApiKeyScope[],
      createdAt: String(r.created_at),
    };
  }

  public createOAuthCode(params: {
    clientId: string;
    userId: string;
    workspaceId: string;
    redirectUri: string;
    codeChallenge: string;
    scopes: ApiKeyScope[];
  }): string {
    const code = `code_${randomBytes(18).toString('base64url')}`;
    this.db
      .prepare(
        'INSERT INTO oauth_codes (code, client_id, user_id, workspace_id, redirect_uri, code_challenge, scopes_json, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        code,
        params.clientId,
        params.userId,
        params.workspaceId,
        params.redirectUri,
        params.codeChallenge,
        JSON.stringify(params.scopes),
        Date.now() + 5 * 60_000,
      );
    return code;
  }

  public exchangeOAuthCode(params: {
    code: string;
    clientId: string;
    redirectUri: string;
    codeVerifier: string;
  }): { accessToken: string; refreshToken: string; expiresIn: number; scope: string; connectionId: string } {
    const r = this.db.prepare('SELECT * FROM oauth_codes WHERE code = ?').get(params.code) as Record<string, unknown> | undefined;
    if (!r) throw new Error('INVALID_GRANT: Unknown authorization code');
    this.db.prepare('DELETE FROM oauth_codes WHERE code = ?').run(params.code);

    if (Date.now() > Number(r.expires_at)) throw new Error('INVALID_GRANT: Authorization code expired');
    if (String(r.client_id) !== params.clientId || String(r.redirect_uri) !== params.redirectUri) {
      throw new Error('INVALID_GRANT: Client or redirect_uri mismatch');
    }

    const challenge = createHash('sha256').update(params.codeVerifier).digest('base64url');
    if (challenge !== String(r.code_challenge)) {
      throw new Error('INVALID_GRANT: PKCE code_verifier mismatch');
    }

    const client = this.getOAuthClient(params.clientId);
    const connId = `mcpc_${randomUUID().slice(0, 10)}`;
    const now = this.now();
    this.db
      .prepare(
        'INSERT INTO mcp_connections (id, workspace_id, user_id, client_id, client_name, scopes_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(connId, String(r.workspace_id), String(r.user_id), params.clientId, client?.clientName ?? 'MCP Client', String(r.scopes_json), now);

    const accessToken = `mcat_${randomBytes(24).toString('base64url')}`;
    const refreshToken = `mcrt_${randomBytes(24).toString('base64url')}`;
    const expiresAt = Date.now() + 24 * 3600_000; // 24h tokens per Recon Notes

    this.db
      .prepare(
        'INSERT INTO oauth_tokens (token_hash, refresh_token_hash, connection_id, user_id, workspace_id, client_id, scopes_json, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        this.hashSecret(accessToken),
        this.hashSecret(refreshToken),
        connId,
        String(r.user_id),
        String(r.workspace_id),
        params.clientId,
        String(r.scopes_json),
        expiresAt,
      );

    this.recordAudit(String(r.workspace_id), String(r.user_id), 'mcp_oauth', 'mcp.connect', connId, {
      clientId: params.clientId,
    });

    const scopes = JSON.parse(String(r.scopes_json)) as string[];
    return { accessToken, refreshToken, expiresIn: 86400, scope: scopes.join(' '), connectionId: connId };
  }

  public refreshOAuthToken(refreshToken: string): { accessToken: string; refreshToken: string; expiresIn: number } {
    const r = this.db
      .prepare('SELECT * FROM oauth_tokens WHERE refresh_token_hash = ? AND revoked_at IS NULL')
      .get(this.hashSecret(refreshToken)) as Record<string, unknown> | undefined;
    if (!r) throw new Error('INVALID_TOKEN');
    const nextAccess = `mcat_${randomBytes(24).toString('base64url')}`;
    const nextRefresh = `mcrt_${randomBytes(24).toString('base64url')}`;
    const expiresAt = Date.now() + 24 * 3600_000;
    this.db
      .prepare('UPDATE oauth_tokens SET token_hash = ?, refresh_token_hash = ?, expires_at = ? WHERE refresh_token_hash = ?')
      .run(this.hashSecret(nextAccess), this.hashSecret(nextRefresh), expiresAt, this.hashSecret(refreshToken));
    return { accessToken: nextAccess, refreshToken: nextRefresh, expiresIn: 86400 };
  }

  public resolveMcpToken(token: string): {
    connectionId: string;
    user: User;
    workspace: Workspace;
    scopes: ApiKeyScope[];
  } | { errorCode: 'EXPIRED' | 'REVOKED' | 'INVALID' } {
    if (token.startsWith('stl_')) {
      const api = this.resolveApiKey(token);
      if (!api) return { errorCode: 'INVALID' };
      return { connectionId: api.apiKey.id, user: api.user, workspace: api.workspace, scopes: api.apiKey.scopes };
    }
    const r = this.db.prepare('SELECT * FROM oauth_tokens WHERE token_hash = ?').get(this.hashSecret(token)) as Record<string, unknown> | undefined;
    if (!r) return { errorCode: 'INVALID' };
    if (r.revoked_at) return { errorCode: 'REVOKED' };
    if (Date.now() > Number(r.expires_at)) return { errorCode: 'EXPIRED' };
    this.db.prepare('UPDATE mcp_connections SET last_used_at = ? WHERE id = ?').run(this.now(), String(r.connection_id));
    const user = this.getUserById(String(r.user_id));
    const workspace = this.getWorkspaceById(String(r.workspace_id));
    if (!user || !workspace) return { errorCode: 'INVALID' };
    return {
      connectionId: String(r.connection_id),
      user,
      workspace,
      scopes: JSON.parse(String(r.scopes_json)) as ApiKeyScope[],
    };
  }

  public listMcpConnections(workspaceId: string): McpConnection[] {
    const rows = this.db.prepare('SELECT * FROM mcp_connections WHERE workspace_id = ? ORDER BY created_at DESC').all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      userId: String(r.user_id),
      clientId: String(r.client_id),
      clientName: String(r.client_name),
      scopes: JSON.parse(String(r.scopes_json)) as ApiKeyScope[],
      lastUsedAt: r.last_used_at ? String(r.last_used_at) : undefined,
      revokedAt: r.revoked_at ? String(r.revoked_at) : undefined,
      createdAt: String(r.created_at),
    }));
  }

  public revokeMcpConnection(connectionId: string, workspaceId: string, userId: string): void {
    const now = this.now();
    this.db.prepare('UPDATE mcp_connections SET revoked_at = ? WHERE id = ? AND workspace_id = ?').run(now, connectionId, workspaceId);
    this.db.prepare('UPDATE oauth_tokens SET revoked_at = ? WHERE connection_id = ?').run(now, connectionId);
    this.recordAudit(workspaceId, userId, 'web', 'mcp.revoke', connectionId);
  }

  // ── AUDIT LOG ───────────────────────────────────────────────────────────────
  public recordAudit(
    workspaceId: string,
    actorUserId: string,
    actorVia: AuditLogEntry['actorVia'],
    action: AuditLogEntry['action'],
    targetId: string,
    metadata?: Record<string, unknown>,
  ): void {
    const id = `aud_${randomUUID().slice(0, 10)}`;
    this.db
      .prepare(
        'INSERT INTO audit_logs (id, workspace_id, actor_user_id, actor_via, action, target_id, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(id, workspaceId, actorUserId, actorVia, action, targetId, metadata ? JSON.stringify(metadata) : null, this.now());
  }

  public listAuditLogs(workspaceId: string): AuditLogEntry[] {
    const rows = this.db
      .prepare('SELECT * FROM audit_logs WHERE workspace_id = ? ORDER BY rowid DESC LIMIT 100')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      actorUserId: String(r.actor_user_id),
      actorVia: String(r.actor_via) as AuditLogEntry['actorVia'],
      action: String(r.action) as AuditLogEntry['action'],
      targetId: String(r.target_id),
      metadata: r.metadata_json ? (JSON.parse(String(r.metadata_json)) as Record<string, unknown>) : undefined,
      createdAt: String(r.created_at),
    }));
  }

  // ── GENERATION PIPELINE WITH RESERVE-THEN-SETTLE ────────────────────────────
  public startPlanGeneration(params: {
    workspaceId: string;
    userId: string;
    input: GenerationInput;
    idempotencyKey?: string;
    autoBuild?: boolean;
    simulateFailAtSection?: number;
    simulateHeroFail?: boolean;
  }): GenerationJob {
    if (params.idempotencyKey) {
      const existing = this.db
        .prepare('SELECT * FROM generation_jobs WHERE workspace_id = ? AND idempotency_key = ?')
        .get(params.workspaceId, params.idempotencyKey) as Record<string, unknown> | undefined;
      if (existing) return this.rowToJob(existing);
    }

    const jobId = `job_${randomUUID().slice(0, 12)}`;
    const sourceDoc = ingestSourceInput(params.input);
    const plan = planScenes(sourceDoc, `plan_${jobId}`);

    // Create placeholder generating story immediately
    const draftPage: Page = assembleGeneratedPage(sourceDoc, [
      buildSceneSection(plan.scenes[0], sourceDoc, 0),
    ]);
    const story = this.createStory({
      workspaceId: params.workspaceId,
      userId: params.userId,
      origin: 'ai',
      page: draftPage,
      status: 'generating',
    });

    const now = this.now();
    this.db
      .prepare(
        `INSERT INTO generation_jobs (id, workspace_id, user_id, story_id, idempotency_key, stage, progress_done, progress_total, reserved_credits, settled_credits, source_doc_json, scene_plan_json, built_sections_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        jobId,
        params.workspaceId,
        params.userId,
        story.id,
        params.idempotencyKey ?? null,
        'awaiting_plan_approval',
        0,
        plan.scenes.length,
        0,
        0,
        JSON.stringify(sourceDoc),
        JSON.stringify(plan),
        JSON.stringify([]),
        now,
        now,
      );

    if (params.autoBuild) {
      return this.executeBuildFromPlan(jobId, plan, {
        simulateFailAtSection: params.simulateFailAtSection,
        simulateHeroFail: params.simulateHeroFail,
      });
    }
    return this.getJobById(jobId)!;
  }

  public executeBuildFromPlan(
    jobId: string,
    updatedPlan?: ScenePlan,
    opts: { simulateFailAtSection?: number; simulateHeroFail?: boolean } = {},
  ): GenerationJob {
    const job = this.getJobById(jobId);
    if (!job || !job.sourceDoc) throw new Error('JOB_NOT_FOUND');
    if (job.stage === 'done') return job;

    const plan = updatedPlan ?? job.scenePlan!;
    const reserveAmount = Math.max(CREDIT_COSTS.storyGenerationMin, Math.min(CREDIT_COSTS.storyGenerationMax, plan.maxReserveCredits));

    // Reserve upfront (idempotency-keyed)
    this.appendLedger({
      workspaceId: job.workspaceId,
      userId: job.userId,
      storyId: job.storyId,
      jobId: job.id,
      idempotencyKey: `reserve_${job.id}`,
      reason: 'story_generation',
      amount: -reserveAmount,
      metadata: { stage: 'reserve', sceneCount: plan.scenes.length },
    });

    this.db
      .prepare('UPDATE generation_jobs SET stage = ?, scene_plan_json = ?, reserved_credits = ?, progress_total = ?, updated_at = ? WHERE id = ?')
      .run('building', JSON.stringify(plan), reserveAmount, plan.scenes.length, this.now(), jobId);

    const builtSections: Page['sections'] = [];
    let actualCredits = 16; // base assembly

    try {
      for (let i = 0; i < plan.scenes.length; i++) {
        if (opts.simulateFailAtSection !== undefined && i === opts.simulateFailAtSection) {
          throw new Error(`Simulated build failure at section ${i + 1}`);
        }
        const sc = plan.scenes[i];
        const sec = buildSceneSection(sc, job.sourceDoc, i);
        builtSections.push(sec);
        actualCredits += sc.needsGeneratedImages * CREDIT_COSTS.image;

        this.db
          .prepare('UPDATE generation_jobs SET progress_done = ?, built_sections_json = ?, updated_at = ? WHERE id = ?')
          .run(i + 1, JSON.stringify(builtSections), this.now(), jobId);
      }

      // Stage 4 — Hero
      this.db.prepare('UPDATE generation_jobs SET stage = ?, updated_at = ? WHERE id = ?').run('hero', this.now(), jobId);
      const heroFailed = Boolean(opts.simulateHeroFail);
      if (!heroFailed) {
        actualCredits += CREDIT_COSTS.heroVideo;
      }
      const clampedActual = Math.max(CREDIT_COSTS.storyGenerationMin, Math.min(reserveAmount, actualCredits));
      const refund = reserveAmount - clampedActual;
      if (refund > 0) {
        this.appendLedger({
          workspaceId: job.workspaceId,
          userId: job.userId,
          storyId: job.storyId,
          jobId: job.id,
          idempotencyKey: `settle_${job.id}`,
          reason: 'refund_unused',
          amount: refund,
          metadata: { reserved: reserveAmount, settled: clampedActual, heroFailed },
        });
      }

      const finalPage = assembleGeneratedPage(job.sourceDoc, builtSections, heroFailed);
      this.db
        .prepare('UPDATE stories SET status = ?, page_json = ?, updated_at = ? WHERE id = ?')
        .run('draft', JSON.stringify(finalPage), this.now(), job.storyId);

      this.db
        .prepare('UPDATE generation_jobs SET stage = ?, settled_credits = ?, updated_at = ? WHERE id = ?')
        .run('done', clampedActual, this.now(), jobId);
      return this.getJobById(jobId)!;
    } catch (err) {
      // Failure mid-build: refund remaining unspent reservation cleanly, keep partial sections
      const spentSoFar = Math.min(reserveAmount, actualCredits);
      const refund = reserveAmount - spentSoFar;
      if (refund > 0) {
        this.appendLedger({
          workspaceId: job.workspaceId,
          userId: job.userId,
          storyId: job.storyId,
          jobId: job.id,
          idempotencyKey: `fail_refund_${job.id}`,
          reason: 'refund_failed',
          amount: refund,
          metadata: { error: err instanceof Error ? err.message : 'failed', builtCount: builtSections.length },
        });
      }
      if (builtSections.length > 0) {
        const partialPage = assembleGeneratedPage(job.sourceDoc, builtSections, true);
        this.db
          .prepare('UPDATE stories SET status = ?, page_json = ?, updated_at = ? WHERE id = ?')
          .run('draft', JSON.stringify(partialPage), this.now(), job.storyId);
      }
      this.db
        .prepare('UPDATE generation_jobs SET stage = ?, settled_credits = ?, error = ?, updated_at = ? WHERE id = ?')
        .run('failed', spentSoFar, err instanceof Error ? err.message : 'Build failed', this.now(), jobId);
      return this.getJobById(jobId)!;
    }
  }

  public getJobById(id: string): GenerationJob | null {
    const r = this.db.prepare('SELECT * FROM generation_jobs WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return r ? this.rowToJob(r) : null;
  }

  public getJobByStoryId(storyId: string): GenerationJob | null {
    const r = this.db
      .prepare('SELECT * FROM generation_jobs WHERE story_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(storyId) as Record<string, unknown> | undefined;
    return r ? this.rowToJob(r) : null;
  }

  private rowToJob(r: Record<string, unknown>): GenerationJob {
    return {
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      userId: String(r.user_id),
      storyId: String(r.story_id),
      idempotencyKey: r.idempotency_key ? String(r.idempotency_key) : undefined,
      stage: String(r.stage) as GenerationStage,
      progressDone: Number(r.progress_done),
      progressTotal: Number(r.progress_total),
      reservedCredits: Number(r.reserved_credits),
      settledCredits: Number(r.settled_credits),
      sourceDoc: r.source_doc_json ? (JSON.parse(String(r.source_doc_json)) as SourceDocument) : undefined,
      scenePlan: r.scene_plan_json ? (JSON.parse(String(r.scene_plan_json)) as ScenePlan) : undefined,
      builtSections: JSON.parse(String(r.built_sections_json)) as Page['sections'],
      error: r.error ? String(r.error) : undefined,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  public listWorkspaceMedia(workspaceId: string): WorkspaceMediaItem[] {
    const rows = this.db
      .prepare('SELECT id, workspace_id, source, title, prompt, model_id, credits_spent, mime_type, created_at FROM workspace_media WHERE workspace_id = ? ORDER BY created_at DESC')
      .all(workspaceId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      workspaceId: String(r.workspace_id),
      source: r.source === 'ai' ? 'ai' : 'upload',
      title: String(r.title),
      prompt: r.prompt ? String(r.prompt) : undefined,
      modelId: r.model_id ? String(r.model_id) : undefined,
      creditsSpent: Number(r.credits_spent ?? 0),
      mimeType: String(r.mime_type),
      url: `/api/media/${String(r.id)}/file`,
      createdAt: String(r.created_at),
    }));
  }

  public getWorkspaceMediaFile(id: string): { mimeType: string; buffer: Buffer; dataUri: string } | null {
    const row = this.db
      .prepare('SELECT mime_type, data_uri FROM workspace_media WHERE id = ?')
      .get(id) as { mime_type: string; data_uri: string } | undefined;
    if (!row) return null;
    const dataUri = String(row.data_uri);
    const comma = dataUri.indexOf(',');
    const meta = comma >= 0 ? dataUri.slice(0, comma) : '';
    const rawPayload = comma >= 0 ? dataUri.slice(comma + 1) : dataUri;
    const isBase64 = meta.includes(';base64');
    const buffer = isBase64
      ? Buffer.from(rawPayload, 'base64')
      : Buffer.from(decodeURIComponent(rawPayload), 'utf8');
    return { mimeType: String(row.mime_type), buffer, dataUri };
  }

  public getWorkspaceMediaAssetMap(workspaceId: string): Record<string, string> {
    const rows = this.db
      .prepare('SELECT id, data_uri FROM workspace_media WHERE workspace_id = ?')
      .all(workspaceId) as Array<{ id: string; data_uri: string }>;
    const map: Record<string, string> = {};
    for (const r of rows) {
      map[`/api/media/${String(r.id)}/file`] = String(r.data_uri);
    }
    return map;
  }

  public saveUploadedMedia(params: {
    workspaceId: string;
    filename: string;
    mimeType: string;
    dataUri: string;
  }): WorkspaceMediaItem {
    const mime = params.mimeType.startsWith('image/') ? params.mimeType : 'image/png';
    if (!params.dataUri.startsWith('data:image/')) {
      throw new Error('INVALID_MEDIA: Uploaded asset must be a valid image data URI.');
    }
    if (params.dataUri.length > 3_600_000) {
      throw new Error('INVALID_MEDIA: Uploaded image exceeds maximum 2.5 MB size.');
    }
    const id = `med_${randomUUID().slice(0, 12)}`;
    const now = this.now();
    const cleanTitle = (params.filename || 'Uploaded image').trim().slice(0, 120) || 'Uploaded image';
    this.db
      .prepare(
        `INSERT INTO workspace_media (id, workspace_id, source, title, prompt, model_id, credits_spent, mime_type, data_uri, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, params.workspaceId, 'upload', cleanTitle, null, null, 0, mime, params.dataUri, now);
    return {
      id,
      workspaceId: params.workspaceId,
      source: 'upload',
      title: cleanTitle,
      creditsSpent: 0,
      mimeType: mime,
      url: `/api/media/${id}/file`,
      createdAt: now,
    };
  }

  public generateAiMedia(params: {
    workspaceId: string;
    userId: string;
    storyId?: string;
    prompt: string;
    modelId?: string;
    accent?: string;
    bg?: string;
  }): { item: WorkspaceMediaItem; balance: number; cost: number } {
    const prompt = params.prompt.trim();
    if (!prompt) {
      throw new Error('INVALID_PROMPT: Image prompt cannot be empty.');
    }
    const model = getAiImageModel(params.modelId);
    const id = `med_${randomUUID().slice(0, 12)}`;
    const now = this.now();
    const ledger = this.appendLedger({
      workspaceId: params.workspaceId,
      userId: params.userId,
      storyId: params.storyId,
      reason: 'image',
      amount: -model.credits,
      metadata: { mediaId: id, prompt: prompt.slice(0, 160), modelId: model.id, modelName: model.name },
    });
    const dataUri = buildAiGeneratedImageSvg(prompt, {
      accent: params.accent,
      bg: params.bg,
      modelName: model.name,
      variation: Date.now() % 10_000,
    });
    const title = prompt.length > 48 ? `${prompt.slice(0, 48)}...` : prompt;
    this.db
      .prepare(
        `INSERT INTO workspace_media (id, workspace_id, source, title, prompt, model_id, credits_spent, mime_type, data_uri, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, params.workspaceId, 'ai', title, prompt, model.id, model.credits, 'image/svg+xml', dataUri, now);

    return {
      item: {
        id,
        workspaceId: params.workspaceId,
        source: 'ai',
        title,
        prompt,
        modelId: model.id,
        creditsSpent: model.credits,
        mimeType: 'image/svg+xml',
        url: `/api/media/${id}/file`,
        createdAt: now,
      },
      balance: ledger.balanceAfter,
      cost: model.credits,
    };
  }
}
