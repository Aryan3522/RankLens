import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { v4 as uuid } from "uuid";
import bcrypt from "bcryptjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (_db) return _db;
  const dbPath = process.env.DATABASE_PATH || path.join(__dirname, "../../data/ranklens.db");
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  _db = new Database(dbPath);
  _db.pragma("journal_mode = WAL");
  _db.pragma("foreign_keys = ON");
  initSchema(_db);
  migrateSchema(_db);
  seedAdmin(_db);
  return _db;
}

function initSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      username TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
      plan TEXT NOT NULL DEFAULT 'free' CHECK(plan IN ('free','pro','enterprise')),
      plan_expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      razorpay_order_id TEXT,
      razorpay_payment_id TEXT,
      amount INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      plan TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','completed','failed','refunded')),
      admin_approved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      plan TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','expired','cancelled')),
      payment_id TEXT REFERENCES payments(id),
      started_at TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sites (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      domain TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0,
      verification_token TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      site_id TEXT REFERENCES sites(id),
      url TEXT NOT NULL,
      platform TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','success','failed')),
      response TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      domain TEXT,
      description TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS analyses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id),
      project_id INTEGER REFERENCES projects(id),
      url TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'website',
      status TEXT NOT NULL DEFAULT 'completed',
      seo_score INTEGER DEFAULT 0,
      issue_count INTEGER DEFAULT 0,
      result TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS analysis_quota (
      quota_key TEXT PRIMARY KEY,
      used_count INTEGER NOT NULL DEFAULT 0,
      window_start TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      last_url TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id),
      name TEXT NOT NULL DEFAULT 'Anonymous visitor',
      role TEXT NOT NULL DEFAULT 'RankLens user',
      liked TEXT NOT NULL DEFAULT '',
      improve TEXT NOT NULL DEFAULT '',
      rating INTEGER NOT NULL DEFAULT 5 CHECK(rating >= 1 AND rating <= 5),
      tags TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published','hidden')),
      client_device_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS keywords (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL REFERENCES users(id),
      project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
      keyword TEXT NOT NULL,
      current_rank INTEGER,
      previous_rank INTEGER,
      search_volume INTEGER,
      difficulty INTEGER,
      trend TEXT DEFAULT 'stable',
      client_ref TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS keyword_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      keyword_id INTEGER NOT NULL REFERENCES keywords(id) ON DELETE CASCADE,
      rank INTEGER,
      notes TEXT,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS shared_reports (
      token TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id),
      url TEXT NOT NULL,
      title TEXT,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS analysis_cache_store (
      cache_key TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      stored_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rate_limits (
      rate_key TEXT PRIMARY KEY,
      count INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL
    );
  `);
}

function migrateSchema(db: Database.Database) {
  const safeExec = (sql: string) => {
    try {
      db.exec(sql);
    } catch {
      // Column or index already exists
    }
  };
  safeExec("ALTER TABLE users ADD COLUMN username TEXT UNIQUE");
  safeExec("ALTER TABLE projects ADD COLUMN client_ref TEXT");
  safeExec("ALTER TABLE analyses ADD COLUMN client_ref TEXT");
  safeExec("CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_user_ref ON projects(user_id, client_ref) WHERE client_ref IS NOT NULL");
  safeExec("CREATE UNIQUE INDEX IF NOT EXISTS idx_analyses_user_ref ON analyses(user_id, client_ref) WHERE client_ref IS NOT NULL");
  safeExec("CREATE UNIQUE INDEX IF NOT EXISTS idx_keywords_user_ref ON keywords(user_id, client_ref) WHERE client_ref IS NOT NULL");
}

export const OWNER_EMAIL = "aryanhooda3522@gmail.com";

export function isOwnerEmail(email?: string | null): boolean {
  return typeof email === "string" && email.trim().toLowerCase() === OWNER_EMAIL;
}

function withOwnerPrivileges<T extends Record<string, any> | undefined>(user: T): T {
  if (user && isOwnerEmail(user.email)) {
    return {
      ...user,
      role: "admin",
      plan: "enterprise",
      plan_expires_at: null,
    };
  }
  return user;
}

function seedAdmin(db: Database.Database) {
  const existing = db
    .prepare("SELECT id FROM users WHERE lower(email) = lower(?)")
    .get(OWNER_EMAIL) as { id: string } | undefined;
  if (existing) {
    db.prepare(
      "UPDATE users SET role = 'admin', plan = 'enterprise', plan_expires_at = NULL WHERE id = ?"
    ).run(existing.id);
    return;
  }
  const hash = bcrypt.hashSync("Aryan@root", 10);
  db.prepare(
    "INSERT INTO users (id, email, password_hash, name, role, plan) VALUES (?, ?, ?, ?, 'admin', 'enterprise')"
  ).run(uuid(), OWNER_EMAIL, hash, "Admin");
}

export function createUser(email: string, password: string, name: string, username?: string) {
  const db = getDb();
  const hash = bcrypt.hashSync(password, 10);
  const id = uuid();
  db.prepare(
    "INSERT INTO users (id, email, username, password_hash, name) VALUES (?, ?, ?, ?, ?)"
  ).run(id, email, username || null, hash, name);
  return db.prepare("SELECT id, email, username, name, role, plan, created_at FROM users WHERE id = ?").get(id) as any;
}

export function getUserByEmail(email: string) {
  const db = getDb();
  return withOwnerPrivileges(
    db.prepare("SELECT * FROM users WHERE lower(email) = lower(?)").get(email) as any
  );
}

export function getUserByUsername(username: string) {
  const db = getDb();
  return withOwnerPrivileges(
    db.prepare("SELECT * FROM users WHERE username = ?").get(username) as any
  );
}

export function getUserByEmailOrUsername(login: string) {
  const db = getDb();
  return withOwnerPrivileges(
    db.prepare("SELECT * FROM users WHERE lower(email) = lower(?) OR lower(username) = lower(?)").get(login, login) as any
  );
}

export function getUserById(id: string) {
  const db = getDb();
  return withOwnerPrivileges(
    db.prepare("SELECT id, email, username, name, role, plan, plan_expires_at, created_at FROM users WHERE id = ?").get(id) as any
  );
}

export function updateUserProfile(userId: string, data: { name?: string; username?: string }) {
  const db = getDb();
  const fields: string[] = [];
  const values: any[] = [];
  if (data.name !== undefined) { fields.push("name = ?"); values.push(data.name); }
  if (data.username !== undefined) { fields.push("username = ?"); values.push(data.username); }
  if (fields.length === 0) return getUserById(userId);
  values.push(userId);
  db.prepare(`UPDATE users SET ${fields.join(", ")} WHERE id = ?`).run(...values);
  return getUserById(userId);
}

export function updateUserPlan(userId: string, plan: string) {
  const db = getDb();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare("UPDATE users SET plan = ?, plan_expires_at = ? WHERE id = ?").run(plan, expiresAt, userId);
}

export function updateUserPassword(userId: string, password: string) {
  const db = getDb();
  const hash = bcrypt.hashSync(password, 10);
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, userId);
}

export function listAllUsers() {
  const db = getDb();
  return db.prepare("SELECT id, email, name, role, plan, plan_expires_at, created_at FROM users ORDER BY created_at DESC").all();
}

export function getUsersCount() {
  const db = getDb();
  return (db.prepare("SELECT COUNT(*) as count FROM users").get() as any).count;
}

export function createPayment(userId: string, amount: number, plan: string, orderId: string, status = "pending") {
  const db = getDb();
  const id = uuid();
  db.prepare(
    "INSERT INTO payments (id, user_id, razorpay_order_id, amount, plan, status) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(id, userId, orderId, amount, plan, status);
  return db.prepare("SELECT * FROM payments WHERE id = ?").get(id) as any;
}

export function updatePayment(orderId: string, paymentId: string, status: string) {
  const db = getDb();
  db.prepare(
    "UPDATE payments SET razorpay_payment_id = ?, status = ? WHERE razorpay_order_id = ?"
  ).run(paymentId, status, orderId);
  return db.prepare("SELECT * FROM payments WHERE razorpay_order_id = ?").get(orderId) as any;
}

export function declinePayment(paymentId: string) {
  const db = getDb();
  db.prepare("UPDATE payments SET status = 'failed', admin_approved = 0 WHERE id = ?").run(paymentId);
}

export function approvePayment(paymentId: string) {
  const db = getDb();
  db.prepare("UPDATE payments SET admin_approved = 1 WHERE id = ?").run(paymentId);
  const payment = db.prepare("SELECT * FROM payments WHERE id = ?").get(paymentId) as any;
  if (payment) {
    updateUserPlan(payment.user_id, payment.plan);
    const subId = uuid();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    db.prepare(
      "INSERT INTO subscriptions (id, user_id, plan, status, payment_id, started_at, expires_at) VALUES (?, ?, ?, 'active', ?, datetime('now'), ?)"
    ).run(subId, payment.user_id, payment.plan, paymentId, expiresAt);
  }
}

export function listPayments(limit = 50, offset = 0) {
  const db = getDb();
  const payments = db.prepare(
    `SELECT p.*, u.email as user_email, u.name as user_name
     FROM payments p JOIN users u ON p.user_id = u.id
     ORDER BY p.created_at DESC LIMIT ? OFFSET ?`
  ).all(limit, offset);
  const total = (db.prepare("SELECT COUNT(*) as count FROM payments").get() as any).count;
  return { payments, total };
}

export function listSubscriptions(limit = 50, offset = 0) {
  const db = getDb();
  const subs = db.prepare(
    `SELECT s.*, u.email as user_email, u.name as user_name
     FROM subscriptions s JOIN users u ON s.user_id = u.id
     ORDER BY s.created_at DESC LIMIT ? OFFSET ?`
  ).all(limit, offset);
  const total = (db.prepare("SELECT COUNT(*) as count FROM subscriptions").get() as any).count;
  return { subscriptions: subs, total };
}

export function getPaymentStats() {
  const db = getDb();
  const total = (db.prepare("SELECT COUNT(*) as count FROM payments").get() as any).count;
  const completed = (db.prepare("SELECT COUNT(*) as count FROM payments WHERE status = 'completed'").get() as any).count;
  const pending = (db.prepare("SELECT COUNT(*) as count FROM payments WHERE status = 'pending'").get() as any).count;
  const approved = (db.prepare("SELECT COUNT(*) as count FROM payments WHERE admin_approved = 1").get() as any).count;
  const revenue = (db.prepare("SELECT COALESCE(SUM(amount), 0) as total FROM payments WHERE status = 'completed' AND admin_approved = 1").get() as any).total;
  const byPlan = db.prepare(
    "SELECT plan, COUNT(*) as count, COALESCE(SUM(amount), 0) as revenue FROM payments WHERE status = 'completed' GROUP BY plan"
  ).all();
  return { total, completed, pending, approved, revenue, byPlan };
}

export function createSite(userId: string, domain: string) {
  const db = getDb();
  const id = uuid();
  const token = uuid().replace(/-/g, "").slice(0, 16);
  db.prepare(
    "INSERT INTO sites (id, user_id, domain, verification_token) VALUES (?, ?, ?, ?)"
  ).run(id, userId, domain, token);
  return db.prepare("SELECT * FROM sites WHERE id = ?").get(id) as any;
}

export function getUserSites(userId: string) {
  const db = getDb();
  return db.prepare("SELECT * FROM sites WHERE user_id = ? ORDER BY created_at DESC").all(userId);
}

export function getSiteById(id: string) {
  const db = getDb();
  return db.prepare("SELECT * FROM sites WHERE id = ?").get(id) as any;
}

export function deleteSite(id: string) {
  const db = getDb();
  db.prepare("DELETE FROM sites WHERE id = ?").run(id);
}

export function verifySite(id: string) {
  const db = getDb();
  db.prepare("UPDATE sites SET verified = 1 WHERE id = ?").run(id);
  return db.prepare("SELECT * FROM sites WHERE id = ?").get(id) as any;
}

export function createSubmission(userId: string, url: string, platform: string, siteId?: string) {
  const db = getDb();
  const id = uuid();
  db.prepare(
    "INSERT INTO submissions (id, user_id, site_id, url, platform) VALUES (?, ?, ?, ?, ?)"
  ).run(id, userId, siteId || null, url, platform);
  return db.prepare("SELECT * FROM submissions WHERE id = ?").get(id) as any;
}

export function updateSubmissionStatus(id: string, status: string, response?: string) {
  const db = getDb();
  db.prepare(
    "UPDATE submissions SET status = ?, response = ? WHERE id = ?"
  ).run(status, response || null, id);
}

export function getUserSubmissions(userId: string, limit = 10) {
  const db = getDb();
  return db.prepare(
    "SELECT * FROM submissions WHERE user_id = ? ORDER BY created_at DESC LIMIT ?"
  ).all(userId, limit);
}

export function getSubmissionStats(userId: string) {
  const db = getDb();
  const total = (db.prepare("SELECT COUNT(*) as count FROM submissions WHERE user_id = ?").get(userId) as any).count;
  const today = (db.prepare("SELECT COUNT(*) as count FROM submissions WHERE user_id = ? AND date(created_at) = date('now')").get(userId) as any).count;
  const byPlatform = db.prepare(
    "SELECT platform, COUNT(*) as count FROM submissions WHERE user_id = ? GROUP BY platform"
  ).all(userId) as { platform: string; count: number }[];
  const byPlatformMap: Record<string, number> = {};
  byPlatform.forEach((r) => { byPlatformMap[r.platform] = r.count; });
  return { total, today, byPlatform: byPlatformMap };
}

export function getDetailedSubmissionStats(userId: string) {
  const db = getDb();

  const byPlatform = db.prepare(`
    SELECT
      platform,
      COUNT(*) as total,
      SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as indexed,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending
    FROM submissions WHERE user_id = ?
    GROUP BY platform
  `).all(userId) as { platform: string; total: number; indexed: number; failed: number; pending: number }[];

  const bySite = db.prepare(`
    SELECT
      s.id,
      s.domain,
      s.verified,
      COUNT(sub.id) as total_submissions,
      SUM(CASE WHEN sub.status = 'success' THEN 1 ELSE 0 END) as indexed_pages,
      SUM(CASE WHEN sub.status = 'failed' THEN 1 ELSE 0 END) as failed_pages
    FROM sites s
    LEFT JOIN submissions sub ON sub.site_id = s.id
    WHERE s.user_id = ?
    GROUP BY s.id
    ORDER BY s.created_at DESC
  `).all(userId) as {
    id: string;
    domain: string;
    verified: number;
    total_submissions: number;
    indexed_pages: number;
    failed_pages: number;
  }[];

  const daily = db.prepare(`
    SELECT
      date(created_at) as day,
      COUNT(*) as total,
      SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as indexed,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed
    FROM submissions WHERE user_id = ? AND created_at >= datetime('now', '-30 days')
    GROUP BY date(created_at)
    ORDER BY day ASC
  `).all(userId) as { day: string; total: number; indexed: number; failed: number }[];

  const total = (db.prepare("SELECT COUNT(*) as count FROM submissions WHERE user_id = ?").get(userId) as any).count;
  const totalIndexed = (db.prepare("SELECT COUNT(*) as count FROM submissions WHERE user_id = ? AND status = 'success'").get(userId) as any).count;
  const totalFailed = (db.prepare("SELECT COUNT(*) as count FROM submissions WHERE user_id = ? AND status = 'failed'").get(userId) as any).count;
  const totalPending = total - totalIndexed - totalFailed;

  return { total, totalIndexed, totalFailed, totalPending, byPlatform, bySite, daily };
}

export function createProject(
  userId: string,
  name: string,
  domain?: string,
  description?: string,
  clientRef?: string,
) {
  const db = getDb();
  if (clientRef) {
    const existing = db
      .prepare("SELECT * FROM projects WHERE user_id = ? AND client_ref = ?")
      .get(userId, clientRef) as any;
    if (existing) return existing;
  }
  const info = db.prepare(
    "INSERT INTO projects (user_id, name, domain, description, client_ref) VALUES (?, ?, ?, ?, ?)"
  ).run(userId, name, domain || null, description || null, clientRef || null);
  return db.prepare("SELECT * FROM projects WHERE id = ?").get(info.lastInsertRowid) as any;
}

export function getProjectByClientRef(userId: string, clientRef: string) {
  const db = getDb();
  return db
    .prepare("SELECT * FROM projects WHERE user_id = ? AND client_ref = ?")
    .get(userId, clientRef) as any;
}

export function upsertProjectFromClient(
  userId: string,
  data: {
    clientRef: string;
    name: string;
    domain?: string | null;
    description?: string | null;
    createdAt?: string | null;
  },
) {
  const db = getDb();
  const existing = getProjectByClientRef(userId, data.clientRef);
  if (existing) {
    db.prepare("UPDATE projects SET name = ?, domain = ?, description = ? WHERE id = ? AND user_id = ?")
      .run(data.name, data.domain || null, data.description || null, existing.id, userId);
    return db.prepare("SELECT * FROM projects WHERE id = ?").get(existing.id) as any;
  }
  const createdAt = data.createdAt || new Date().toISOString();
  const info = db.prepare(
    "INSERT INTO projects (user_id, name, domain, description, client_ref, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(userId, data.name, data.domain || null, data.description || null, data.clientRef, createdAt);
  return db.prepare("SELECT * FROM projects WHERE id = ?").get(info.lastInsertRowid) as any;
}

export function listProjects(userId: string) {
  const db = getDb();
  return db.prepare(
    `SELECT p.*, (SELECT COUNT(*) FROM analyses a WHERE a.project_id = p.id) as analysis_count
     FROM projects p WHERE p.user_id = ? ORDER BY p.created_at DESC`
  ).all(userId);
}

export function getProjectById(id: number, userId: string) {
  const db = getDb();
  return db.prepare("SELECT * FROM projects WHERE id = ? AND user_id = ?").get(id, userId) as any;
}

export function deleteProject(id: number, userId: string) {
  const db = getDb();
  db.prepare("DELETE FROM analyses WHERE project_id = ?").run(id);
  db.prepare("DELETE FROM projects WHERE id = ? AND user_id = ?").run(id, userId);
}

export function createAnalysisRecord(
  userId: string,
  url: string,
  type: string,
  result: any,
  projectId?: number,
  clientRef?: string,
) {
  const db = getDb();
  const seoScore = result.seoScore ?? 0;
  const issueCount = (result.issues?.length ?? 0) + (result.recommendations?.length ?? 0);
  if (clientRef) {
    const existing = db
      .prepare("SELECT * FROM analyses WHERE user_id = ? AND client_ref = ?")
      .get(userId, clientRef) as any;
    if (existing) {
      db.prepare(
        "UPDATE analyses SET project_id = ?, url = ?, type = ?, status = 'completed', seo_score = ?, issue_count = ?, result = ?, completed_at = datetime('now') WHERE id = ?"
      ).run(projectId || null, url, type, seoScore, issueCount, JSON.stringify(result), existing.id);
      return db.prepare("SELECT * FROM analyses WHERE id = ?").get(existing.id) as any;
    }
  }
  const info = db.prepare(
    "INSERT INTO analyses (user_id, project_id, url, type, status, seo_score, issue_count, result, client_ref, completed_at) VALUES (?, ?, ?, ?, 'completed', ?, ?, ?, ?, datetime('now'))"
  ).run(userId, projectId || null, url, type, seoScore, issueCount, JSON.stringify(result), clientRef || null);
  return db.prepare("SELECT * FROM analyses WHERE id = ?").get(info.lastInsertRowid) as any;
}

export function upsertAnalysisFromClient(
  userId: string,
  data: {
    clientRef: string;
    projectId?: number | null;
    url: string;
    type: string;
    status: string;
    result: any;
    createdAt?: string | null;
    completedAt?: string | null;
  },
) {
  const db = getDb();
  const seoScore = data.result?.seoScore ?? 0;
  const issueCount = (data.result?.issues?.length ?? 0) + (data.result?.recommendations?.length ?? 0);
  const existing = db
    .prepare("SELECT * FROM analyses WHERE user_id = ? AND client_ref = ?")
    .get(userId, data.clientRef) as any;

  if (existing) {
    return existing;
  }

  const createdAt = data.createdAt || new Date().toISOString();
  const completedAt = data.completedAt || createdAt;
  const info = db.prepare(
    `INSERT INTO analyses (user_id, project_id, url, type, status, seo_score, issue_count, result, client_ref, created_at, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    userId,
    data.projectId || null,
    data.url,
    data.type,
    data.status || "completed",
    seoScore,
    issueCount,
    JSON.stringify(data.result || {}),
    data.clientRef,
    createdAt,
    completedAt,
  );
  return db.prepare("SELECT * FROM analyses WHERE id = ?").get(info.lastInsertRowid) as any;
}

export function listAnalyses(userId: string) {
  const db = getDb();
  return db.prepare(
    "SELECT * FROM analyses WHERE user_id = ? ORDER BY created_at DESC"
  ).all(userId);
}

export function getAnalysisById(id: number, userId: string) {
  const db = getDb();
  return db.prepare("SELECT * FROM analyses WHERE id = ? AND user_id = ?").get(id, userId) as any;
}

export function deleteAnalysisRecord(id: number, userId: string) {
  const db = getDb();
  db.prepare("DELETE FROM analyses WHERE id = ? AND user_id = ?").run(id, userId);
}

// ======================================================
// 24-HOUR ANALYSIS QUOTA (Free accounts & Anonymous visitors)
// ======================================================

const QUOTA_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface DailyQuotaStatus {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  resetsAt: string | null;
  retryAfterSeconds: number;
}

export function checkDailyQuota(keys: string[], limit = 1): DailyQuotaStatus {
  const db = getDb();
  const uniqueKeys = [...new Set(keys.filter(Boolean))];
  if (uniqueKeys.length === 0) {
    return { allowed: true, used: 0, limit, remaining: limit, resetsAt: null, retryAfterSeconds: 0 };
  }

  const nowMs = Date.now();
  const placeholders = uniqueKeys.map(() => "?").join(", ");
  const rows = db
    .prepare(`SELECT quota_key, used_count, expires_at FROM analysis_quota WHERE quota_key IN (${placeholders})`)
    .all(...uniqueKeys) as Array<{ quota_key: string; used_count: number; expires_at: string }>;

  let maxUsed = 0;
  let earliestResetMs = 0;

  for (const row of rows) {
    const expMs = Date.parse(row.expires_at);
    if (!Number.isFinite(expMs) || expMs <= nowMs) {
      continue;
    }
    if (row.used_count > maxUsed) {
      maxUsed = row.used_count;
    }
    if (row.used_count >= limit && (earliestResetMs === 0 || expMs > earliestResetMs)) {
      earliestResetMs = expMs;
    }
  }

  const remaining = Math.max(0, limit - maxUsed);
  const allowed = maxUsed < limit;
  const retryAfterSeconds = !allowed && earliestResetMs > nowMs
    ? Math.max(1, Math.ceil((earliestResetMs - nowMs) / 1000))
    : 0;

  return {
    allowed,
    used: maxUsed,
    limit,
    remaining,
    resetsAt: earliestResetMs > nowMs ? new Date(earliestResetMs).toISOString() : null,
    retryAfterSeconds,
  };
}

export function recordDailyQuotaUsage(keys: string[], url: string): DailyQuotaStatus {
  const db = getDb();
  const uniqueKeys = [...new Set(keys.filter(Boolean))];
  const now = new Date();
  const nowIso = now.toISOString();
  const nextExpiryIso = new Date(now.getTime() + QUOTA_WINDOW_MS).toISOString();

  const upsert = db.transaction(() => {
    for (const key of uniqueKeys) {
      const existing = db
        .prepare("SELECT used_count, window_start, expires_at FROM analysis_quota WHERE quota_key = ?")
        .get(key) as { used_count: number; window_start: string; expires_at: string } | undefined;

      const existingExpMs = existing ? Date.parse(existing.expires_at) : 0;
      if (!existing || !Number.isFinite(existingExpMs) || existingExpMs <= now.getTime()) {
        db.prepare(
          `INSERT INTO analysis_quota (quota_key, used_count, window_start, expires_at, last_url, updated_at)
           VALUES (?, 1, ?, ?, ?, ?)
           ON CONFLICT(quota_key) DO UPDATE SET
             used_count = 1,
             window_start = excluded.window_start,
             expires_at = excluded.expires_at,
             last_url = excluded.last_url,
             updated_at = excluded.updated_at`
        ).run(key, nowIso, nextExpiryIso, url, nowIso);
      } else {
        db.prepare(
          `UPDATE analysis_quota
           SET used_count = used_count + 1, last_url = ?, updated_at = ?
           WHERE quota_key = ?`
        ).run(url, nowIso, key);
      }
    }
  });

  upsert();
  return checkDailyQuota(uniqueKeys, 1);
}

// ======================================================
// CLOUD COMMUNITY FEEDBACK
// ======================================================

export interface FeedbackRow {
  id: string;
  user_id: string | null;
  user_email?: string | null;
  name: string;
  role: string;
  liked: string;
  improve: string;
  rating: number;
  tags: string[];
  status: "published" | "hidden";
  client_device_id: string | null;
  created_at: string;
}

function parseFeedbackRow(row: any): FeedbackRow {
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(row.tags || "[]");
    if (Array.isArray(parsed)) tags = parsed.filter((t): t is string => typeof t === "string");
  } catch {
    tags = [];
  }
  return {
    id: row.id,
    user_id: row.user_id ?? null,
    user_email: row.user_email ?? null,
    name: row.name,
    role: row.role,
    liked: row.liked,
    improve: row.improve,
    rating: Number(row.rating) || 5,
    tags,
    status: row.status === "hidden" ? "hidden" : "published",
    client_device_id: row.client_device_id ?? null,
    created_at: row.created_at,
  };
}

export function createFeedback(input: {
  userId?: string | null;
  name: string;
  role: string;
  liked: string;
  improve: string;
  rating: number;
  tags: string[];
  clientDeviceId?: string | null;
}): FeedbackRow {
  const db = getDb();
  const id = uuid();
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO feedback (id, user_id, name, role, liked, improve, rating, tags, status, client_device_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?)`
  ).run(
    id,
    input.userId || null,
    input.name || "Anonymous visitor",
    input.role || "RankLens user",
    input.liked || "",
    input.improve || "",
    Math.min(5, Math.max(1, Math.round(input.rating || 5))),
    JSON.stringify(input.tags.slice(0, 3)),
    input.clientDeviceId || null,
    createdAt,
  );
  const row = db.prepare("SELECT * FROM feedback WHERE id = ?").get(id);
  return parseFeedbackRow(row);
}

export function listPublicFeedback(limit = 30): FeedbackRow[] {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM feedback WHERE status = 'published' ORDER BY created_at DESC LIMIT ?")
    .all(Math.min(50, Math.max(1, limit)));
  return rows.map(parseFeedbackRow);
}

export function listAllFeedback(limit = 100): FeedbackRow[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT f.*, u.email as user_email
       FROM feedback f
       LEFT JOIN users u ON f.user_id = u.id
       ORDER BY f.created_at DESC
       LIMIT ?`
    )
    .all(Math.min(200, Math.max(1, limit)));
  return rows.map(parseFeedbackRow);
}

export function updateFeedbackStatus(id: string, status: "published" | "hidden") {
  const db = getDb();
  db.prepare("UPDATE feedback SET status = ? WHERE id = ?").run(status, id);
}

export function deleteFeedbackById(id: string) {
  const db = getDb();
  db.prepare("DELETE FROM feedback WHERE id = ?").run(id);
}

// ======================================================
// KEYWORDS & RANK HISTORY
// ======================================================

export function listKeywords(userId: string, projectId?: number) {
  const db = getDb();
  if (projectId != null) {
    return db
      .prepare("SELECT * FROM keywords WHERE user_id = ? AND project_id = ? ORDER BY created_at DESC")
      .all(userId, projectId) as any[];
  }
  return db
    .prepare("SELECT * FROM keywords WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId) as any[];
}

export function getKeywordById(id: number, userId: string) {
  const db = getDb();
  return db.prepare("SELECT * FROM keywords WHERE id = ? AND user_id = ?").get(id, userId) as any;
}

export function createKeywordRecord(
  userId: string,
  data: {
    projectId?: number | null;
    keyword: string;
    searchVolume?: number | null;
    difficulty?: number | null;
    currentRank?: number | null;
    clientRef?: string;
  },
) {
  const db = getDb();
  if (data.clientRef) {
    const existing = db
      .prepare("SELECT * FROM keywords WHERE user_id = ? AND client_ref = ?")
      .get(userId, data.clientRef) as any;
    if (existing) return existing;
  }
  const now = new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO keywords (user_id, project_id, keyword, current_rank, previous_rank, search_volume, difficulty, trend, client_ref, created_at, updated_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?, 'stable', ?, ?, ?)`,
    )
    .run(
      userId,
      data.projectId ?? null,
      data.keyword.trim(),
      data.currentRank ?? null,
      data.searchVolume ?? null,
      data.difficulty ?? null,
      data.clientRef || null,
      now,
      now,
    );
  const created = db.prepare("SELECT * FROM keywords WHERE id = ?").get(info.lastInsertRowid) as any;
  if (created && data.currentRank != null) {
    db.prepare("INSERT INTO keyword_history (keyword_id, rank, notes, recorded_at) VALUES (?, ?, ?, ?)")
      .run(created.id, data.currentRank, "Initial baseline", now);
  }
  return created;
}

export function upsertKeywordFromClient(
  userId: string,
  data: {
    clientRef: string;
    projectId?: number | null;
    keyword: string;
    currentRank?: number | null;
    previousRank?: number | null;
    searchVolume?: number | null;
    difficulty?: number | null;
    trend?: string | null;
    createdAt?: string | null;
  },
) {
  const db = getDb();
  const existing = db
    .prepare("SELECT * FROM keywords WHERE user_id = ? AND client_ref = ?")
    .get(userId, data.clientRef) as any;
  if (existing) return existing;

  const createdAt = data.createdAt || new Date().toISOString();
  const info = db
    .prepare(
      `INSERT INTO keywords (user_id, project_id, keyword, current_rank, previous_rank, search_volume, difficulty, trend, client_ref, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      userId,
      data.projectId ?? null,
      data.keyword.trim(),
      data.currentRank ?? null,
      data.previousRank ?? null,
      data.searchVolume ?? null,
      data.difficulty ?? null,
      data.trend || "stable",
      data.clientRef,
      createdAt,
      createdAt,
    );
  return db.prepare("SELECT * FROM keywords WHERE id = ?").get(info.lastInsertRowid) as any;
}

export function updateKeywordRankCheck(
  id: number,
  userId: string,
  rank: number | null,
  notes?: string,
) {
  const db = getDb();
  const existing = getKeywordById(id, userId);
  if (!existing) return null;

  const prevRank = existing.current_rank ?? null;
  let trend = "stable";
  if (rank != null && prevRank != null) {
    trend = rank < prevRank ? "up" : rank > prevRank ? "down" : "stable";
  } else if (rank != null && prevRank == null) {
    trend = "up";
  }

  const now = new Date().toISOString();
  db.prepare(
    "UPDATE keywords SET previous_rank = ?, current_rank = ?, trend = ?, updated_at = ? WHERE id = ? AND user_id = ?",
  ).run(prevRank, rank, trend, now, id, userId);

  db.prepare("INSERT INTO keyword_history (keyword_id, rank, notes, recorded_at) VALUES (?, ?, ?, ?)")
    .run(id, rank, notes || null, now);

  return getKeywordById(id, userId);
}

export function listKeywordHistory(keywordId: number, userId: string) {
  const db = getDb();
  const kw = getKeywordById(keywordId, userId);
  if (!kw) return [];
  return db
    .prepare("SELECT * FROM keyword_history WHERE keyword_id = ? ORDER BY recorded_at ASC LIMIT 60")
    .all(keywordId) as any[];
}

export function deleteKeywordRecord(id: number, userId: string) {
  const db = getDb();
  db.prepare("DELETE FROM keywords WHERE id = ? AND user_id = ?").run(id, userId);
}

// ======================================================
// SHAREABLE PUBLIC REPORTS
// ======================================================

export function createSharedReport(
  userId: string | null,
  url: string,
  title: string | null,
  payload: any,
) {
  const db = getDb();
  const token = uuid().replace(/-/g, "").slice(0, 14);
  const createdAt = new Date().toISOString();
  db.prepare(
    "INSERT INTO shared_reports (token, user_id, url, title, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(token, userId, url, title, JSON.stringify(payload), createdAt);
  return { token, url, title, createdAt };
}

export function getSharedReport(token: string) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM shared_reports WHERE token = ?").get(token) as any;
  if (!row) return null;
  return {
    token: row.token,
    url: row.url,
    title: row.title,
    payload: JSON.parse(row.payload),
    createdAt: row.created_at,
  };
}

// ======================================================
// L2 PERSISTENT CACHE & SHARED RATE LIMITS
// ======================================================

export function getPersistentCachedAnalysis(key: string) {
  const db = getDb();
  const row = db
    .prepare("SELECT payload, stored_at, expires_at FROM analysis_cache_store WHERE cache_key = ?")
    .get(key) as { payload: string; stored_at: string; expires_at: string } | undefined;
  if (!row) return null;
  const expMs = Date.parse(row.expires_at);
  if (!Number.isFinite(expMs) || expMs <= Date.now()) {
    db.prepare("DELETE FROM analysis_cache_store WHERE cache_key = ?").run(key);
    return null;
  }
  try {
    return {
      result: JSON.parse(row.payload),
      storedAt: row.stored_at,
      expiresAtMs: expMs,
    };
  } catch {
    return null;
  }
}

export function setPersistentCachedAnalysis(key: string, result: any, ttlMs: number) {
  const db = getDb();
  const now = Date.now();
  db.prepare(
    `INSERT INTO analysis_cache_store (cache_key, payload, stored_at, expires_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET
       payload = excluded.payload,
       stored_at = excluded.stored_at,
       expires_at = excluded.expires_at`,
  ).run(key, JSON.stringify(result), new Date(now).toISOString(), new Date(now + ttlMs).toISOString());
}

export function checkAndIncrementPersistentRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): boolean {
  const db = getDb();
  const now = Date.now();
  const row = db
    .prepare("SELECT count, expires_at FROM rate_limits WHERE rate_key = ?")
    .get(key) as { count: number; expires_at: number } | undefined;

  if (!row || row.expires_at < now) {
    db.prepare(
      `INSERT INTO rate_limits (rate_key, count, expires_at)
       VALUES (?, 1, ?)
       ON CONFLICT(rate_key) DO UPDATE SET count = 1, expires_at = excluded.expires_at`,
    ).run(key, now + windowMs);
    return false;
  }

  if (row.count >= maxRequests) return true;

  db.prepare("UPDATE rate_limits SET count = count + 1 WHERE rate_key = ?").run(key);
  return false;
}

export function cleanupExpiredStorage() {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  try {
    db.prepare("DELETE FROM analysis_cache_store WHERE expires_at <= ?").run(nowIso);
    db.prepare("DELETE FROM rate_limits WHERE expires_at <= ?").run(nowMs);
  } catch {
    // Ignore cleanup errors
  }
}
