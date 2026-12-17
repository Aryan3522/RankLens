import { Router, type IRouter, type Request } from "express";
import { createHash } from "node:crypto";
import { z } from "zod";
import { CreateAnalysisBody } from "../types/generated/api.js";
import { generateSeoAnalysis, type AnalysisStageCallback } from "../lib/seo-analyzer.js";
import {
  analysisQueue,
  QueueFullError,
} from "../lib/concurrency.js";
import {
  analysisCache,
  buildAnalysisCacheKey,
} from "../lib/analysis-cache.js";
import { analysisEvents, type AnalysisProgressPayload } from "../lib/analysis-events.js";
import {
  createAnalysisJob,
  getAnalysisJob,
  updateAnalysisJobProgress,
  completeAnalysisJob,
  failAnalysisJob,
} from "../lib/analysis-jobs.js";
import { validatePublicUrl, UnsafeUrlError } from "../lib/url-guard.js";
import { optionalAuth, requireAuth } from "../middlewares/auth.js";
import {
  createAnalysisRecord,
  listAnalyses,
  getAnalysisById,
  deleteAnalysisRecord,
  getProjectById,
  listProjects,
  listKeywords,
  upsertProjectFromClient,
  upsertAnalysisFromClient,
  upsertKeywordFromClient,
  createSharedReport,
  getSharedReport,
  getUserById,
  isOwnerEmail,
  checkDailyQuota,
  recordDailyQuotaUsage,
} from "../db/index.js";
import { logger } from "../lib/logger.js";

const router: IRouter = Router();

const FREE_DAILY_LIMIT = 1;

function resolveClientIp(req: Request): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0]!.trim();
  }
  return String(req.ip || req.socket?.remoteAddress || "unknown");
}

function buildQuotaContext(req: Request) {
  const dbUser = req.user ? getUserById(req.user.sub) : null;
  const owner = isOwnerEmail(dbUser?.email || req.user?.email);
  const plan = owner ? "enterprise" : (dbUser?.plan || req.user?.plan || "anonymous");
  const role = owner ? "admin" : (dbUser?.role || req.user?.role || "user");
  const isUnlimited = owner || plan === "pro" || plan === "enterprise" || role === "admin";

  const ip = resolveClientIp(req);
  const ua = String(req.headers["user-agent"] || "");
  const lang = String(req.headers["accept-language"] || "");
  const deviceHeader = String(req.headers["x-client-device"] || "").trim().slice(0, 128);
  const signalsHeader = String(req.headers["x-client-signals"] || "").trim().slice(0, 512);
  const bodyObj = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, unknown>;
  const deviceBody = typeof bodyObj.clientDeviceId === "string" ? bodyObj.clientDeviceId.trim().slice(0, 128) : "";
  const signalsBody = typeof bodyObj.clientSignals === "string" ? bodyObj.clientSignals.trim().slice(0, 512) : "";

  const deviceId = deviceHeader || deviceBody;
  const browserSignals = signalsHeader || signalsBody;
  const browserHash = createHash("sha256")
    .update(`${ip}|${ua}|${lang}|${browserSignals}`)
    .digest("hex")
    .slice(0, 32);

  // Free accounts track a dedicated 24h counter per account (plus device id if available).
  // Anonymous visitors track IP address + browser fingerprint + device id.
  const keys: string[] = [];
  if (dbUser) {
    keys.push(`user:${dbUser.id}`);
    if (deviceId) keys.push(`device:${deviceId}`);
  } else {
    keys.push(`ip:${ip}`, `browser:${browserHash}`);
    if (deviceId) keys.push(`device:${deviceId}`);
  }

  return {
    dbUser,
    plan: dbUser ? plan : "anonymous",
    role,
    isUnlimited,
    keys,
    ip,
  };
}

const TIMEOUTS: Record<string, number> = {
  free: 90_000,
  pro: 90_000,
  enterprise: 120_000,
};

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then((val) => { clearTimeout(timer); resolve(val); }).catch((err) => { clearTimeout(timer); reject(err); });
  });
}

// ======================================================
// DAILY QUOTA STATUS
// ======================================================

router.get("/analyses/quota", optionalAuth, (req, res) => {
  const ctx = buildQuotaContext(req);
  if (ctx.isUnlimited) {
    res.json({
      plan: ctx.plan,
      limit: null,
      used: 0,
      remaining: null,
      resetsAt: null,
      retryAfterSeconds: 0,
    });
    return;
  }

  const status = checkDailyQuota(ctx.keys, FREE_DAILY_LIMIT);
  res.json({
    plan: ctx.plan,
    limit: status.limit,
    used: status.used,
    remaining: status.remaining,
    resetsAt: status.resetsAt,
    retryAfterSeconds: status.retryAfterSeconds,
  });
});

function parseStoredResult(raw: string | null | undefined): Record<string, any> {
  if (!raw) return {};
  try {
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

function formatAnalysisDetail(record: any) {
  const result = parseStoredResult(record.result);
  return {
    id: record.id,
    clientRef: record.client_ref || null,
    projectId: record.project_id || null,
    url: record.url,
    type: record.type,
    status: record.status,
    seoScore: result.seoScore ?? record.seo_score,
    performanceScore: result.performanceScore ?? null,
    accessibilityScore: result.accessibilityScore ?? null,
    bestPracticesScore: result.bestPracticesScore ?? null,
    issueCount: record.issue_count,
    metaTitle: result.metaTitle ?? null,
    metaDescription: result.metaDescription ?? null,
    h1Count: result.h1Count ?? null,
    h2Count: result.h2Count ?? null,
    wordCount: result.wordCount ?? null,
    internalLinks: result.internalLinks ?? null,
    externalLinks: result.externalLinks ?? null,
    imagesMissingAlt: result.imagesMissingAlt ?? null,
    pageLoadScore: result.pageLoadScore ?? null,
    mobileScore: result.mobileScore ?? null,
    pageCount: result.pageCount ?? null,
    lcp: result.lcp ?? null,
    cls: result.cls ?? null,
    fcp: result.fcp ?? null,
    tti: result.tti ?? null,
    speedIndex: result.speedIndex ?? null,
    issues: result.issues ?? [],
    recommendations: result.recommendations ?? [],
    aiVisibilityScore: result.aiVisibilityScore ?? result.aiVisibility?.overallScore ?? null,
    aiVisibilityInsights: result.aiVisibilityInsights ?? result.aiVisibility?.insights ?? null,
    aiVisibilityCategories: result.aiVisibilityCategories ?? result.aiVisibility?.categories ?? null,
    aiEngineReadiness: result.aiEngineReadiness ?? null,
    actionPlan: result.actionPlan ?? [],
    summary: result.summary ?? null,
    llmSummary: result.llmSummary ?? null,
    crawlHealth: result.crawlHealth ?? null,
    sampledPages: result.sampledPages ?? [],
    aiAssets: result.aiAssets ?? null,
    comparison: result.comparison ?? null,
    createdAt: record.created_at,
    completedAt: record.completed_at,
  };
}

function isSyncAllowed(user: any): boolean {
  if (!user) return false;
  return (
    isOwnerEmail(user.email) ||
    user.plan === "pro" ||
    user.plan === "enterprise" ||
    user.role === "admin"
  );
}

// ======================================================
// PRO CLOUD SYNC (PROJECTS + ANALYSES)
// ======================================================

const syncPushSchema = z.object({
  projects: z
    .array(
      z.object({
        clientRef: z.string().min(1).max(128),
        name: z.string().min(1).max(255),
        domain: z.string().max(255).nullable().optional(),
        description: z.string().max(1000).nullable().optional(),
        createdAt: z.string().optional(),
      }),
    )
    .max(100)
    .default([]),
  analyses: z
    .array(
      z.object({
        clientRef: z.string().min(1).max(128),
        projectClientRef: z.string().max(128).nullable().optional(),
        projectId: z.number().int().nullable().optional(),
        url: z.string().min(1).max(2048),
        type: z.string().max(40).default("website"),
        status: z.string().max(40).default("completed"),
        result: z.record(z.string(), z.any()),
        createdAt: z.string().optional(),
        completedAt: z.string().nullable().optional(),
      }),
    )
    .max(200)
    .default([]),
  keywords: z
    .array(
      z.object({
        clientRef: z.string().min(1).max(128),
        projectClientRef: z.string().max(128).nullable().optional(),
        projectId: z.number().int().nullable().optional(),
        keyword: z.string().min(1).max(200),
        currentRank: z.number().int().nullable().optional(),
        previousRank: z.number().int().nullable().optional(),
        searchVolume: z.number().int().nullable().optional(),
        difficulty: z.number().int().nullable().optional(),
        trend: z.string().nullable().optional(),
        createdAt: z.string().optional(),
      }),
    )
    .max(300)
    .default([]),
});

router.get("/sync/state", requireAuth, (req, res) => {
  const dbUser = getUserById(req.user!.sub);
  if (!isSyncAllowed(dbUser)) {
    res.json({
      syncEnabled: false,
      plan: dbUser?.plan ?? "free",
      projects: [],
      analyses: [],
      keywords: [],
    });
    return;
  }

  const projects = listProjects(req.user!.sub);
  const analyses = listAnalyses(req.user!.sub).map(formatAnalysisDetail);
  const keywords = listKeywords(req.user!.sub);

  res.json({
    syncEnabled: true,
    plan: dbUser.plan,
    projects,
    analyses,
    keywords,
  });
});

router.post("/sync/push", requireAuth, (req, res) => {
  const dbUser = getUserById(req.user!.sub);
  if (!isSyncAllowed(dbUser)) {
    res.status(403).json({
      error: "Cloud workspace sync requires a Pro or Enterprise plan.",
      code: "PRO_REQUIRED",
    });
    return;
  }

  const parsed = syncPushSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues.map((i) => i.message).join("; ") });
    return;
  }

  const projectMap: Record<string, number> = {};
  for (const proj of parsed.data.projects) {
    const saved = upsertProjectFromClient(req.user!.sub, proj);
    projectMap[proj.clientRef] = saved.id;
  }

  const analysisMap: Record<string, number> = {};
  for (const item of parsed.data.analyses) {
    const resolvedProjectId =
      item.projectId ??
      (item.projectClientRef ? projectMap[item.projectClientRef] ?? null : null);
    const saved = upsertAnalysisFromClient(req.user!.sub, {
      clientRef: item.clientRef,
      projectId: resolvedProjectId,
      url: item.url,
      type: item.type,
      status: item.status,
      result: item.result,
      createdAt: item.createdAt,
      completedAt: item.completedAt,
    });
    analysisMap[item.clientRef] = saved.id;
  }

  const keywordMap: Record<string, number> = {};
  for (const kw of parsed.data.keywords) {
    const resolvedProjectId =
      kw.projectId ??
      (kw.projectClientRef ? projectMap[kw.projectClientRef] ?? null : null);
    const saved = upsertKeywordFromClient(req.user!.sub, {
      clientRef: kw.clientRef,
      projectId: resolvedProjectId,
      keyword: kw.keyword,
      currentRank: kw.currentRank,
      previousRank: kw.previousRank,
      searchVolume: kw.searchVolume,
      difficulty: kw.difficulty,
      trend: kw.trend,
      createdAt: kw.createdAt,
    });
    keywordMap[kw.clientRef] = saved.id;
  }

  res.json({
    synced: true,
    projectMap,
    analysisMap,
    keywordMap,
  });
});

// ======================================================
// ASYNC ANALYSIS JOBS & LIVE SSE STREAM
// ======================================================

router.get("/analyses/jobs/:jobId", optionalAuth, (req, res) => {
  const job = getAnalysisJob(req.params.jobId as string);
  if (!job) {
    res.status(404).json({ error: "Analysis job not found or expired" });
    return;
  }
  res.json({
    jobId: job.jobId,
    status: job.status,
    stage: job.stage,
    progress: job.progress,
    message: job.message,
    result: job.status === "completed" ? job.result : undefined,
    error: job.status === "failed" ? job.error : undefined,
    statusCode: job.statusCode,
  });
});

router.get("/analyses/jobs/:jobId/stream", optionalAuth, (req, res) => {
  const jobId = req.params.jobId as string;
  const job = getAnalysisJob(jobId);
  if (!job) {
    res.status(404).json({ error: "Analysis job not found or expired" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const sendEvent = (payload: AnalysisProgressPayload) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
    if (payload.status === "completed" || payload.status === "failed") {
      clearInterval(heartbeat);
      analysisEvents.off(`job:${jobId}`, sendEvent);
      res.end();
    }
  };

  const heartbeat = setInterval(() => {
    res.write(": heartbeat\n\n");
  }, 15_000);

  // Send immediate snapshot
  sendEvent({
    jobId: job.jobId,
    status: job.status,
    stage: job.stage,
    progress: job.progress,
    message: job.message,
    result: job.status === "completed" ? job.result : undefined,
    error: job.status === "failed" ? job.error : undefined,
    statusCode: job.statusCode,
  });

  if (job.status === "completed" || job.status === "failed") {
    return;
  }

  analysisEvents.on(`job:${jobId}`, sendEvent);
  req.on("close", () => {
    clearInterval(heartbeat);
    analysisEvents.off(`job:${jobId}`, sendEvent);
  });
});

// ======================================================
// SHAREABLE PUBLIC REPORTS (/api/shared)
// ======================================================

const createSharedSchema = z.object({
  url: z.string().min(1).max(2048),
  title: z.string().max(300).nullable().optional(),
  report: z.record(z.string(), z.any()),
});

router.post("/shared", optionalAuth, (req, res) => {
  const parsed = createSharedSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues.map((i) => i.message).join("; ") });
    return;
  }
  const created = createSharedReport(
    req.user?.sub ?? null,
    parsed.data.url,
    parsed.data.title ?? null,
    parsed.data.report,
  );
  res.status(201).json(created);
});

router.get("/shared/:token", (req, res) => {
  const record = getSharedReport(req.params.token as string);
  if (!record) {
    res.status(404).json({ error: "Shared report not found" });
    return;
  }
  res.json(record);
});

// ======================================================
// COMPETITOR SIDE-BY-SIDE COMPARISON
// ======================================================

const compareSchema = z.object({
  primaryUrl: z.string().min(1).max(2048),
  competitorUrl: z.string().min(1).max(2048),
  clientDeviceId: z.string().optional(),
  clientSignals: z.string().optional(),
});

router.post("/analyses/compare", optionalAuth, async (req, res) => {
  const parsed = compareSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues.map((i) => i.message).join("; ") });
    return;
  }

  try {
    await validatePublicUrl(parsed.data.primaryUrl);
    await validatePublicUrl(parsed.data.competitorUrl);
  } catch (err) {
    res.status(400).json({ error: err instanceof UnsafeUrlError ? err.message : "Invalid URL" });
    return;
  }

  const quotaCtx = buildQuotaContext(req);
  if (!quotaCtx.isUnlimited) {
    const quota = checkDailyQuota(quotaCtx.keys, FREE_DAILY_LIMIT);
    if (!quota.allowed) {
      res.setHeader("Retry-After", String(quota.retryAfterSeconds));
      res.status(429).json({
        error: "Daily analysis limit reached. Upgrade to Pro for unlimited comparisons.",
        code: "DAILY_QUOTA_EXCEEDED",
        retryAfter: quota.retryAfterSeconds,
      });
      return;
    }
  }

  const plan = quotaCtx.plan === "anonymous" ? "free" : quotaCtx.plan;
  const timeoutMs = TIMEOUTS[plan] || 90_000;

  try {
    const runOne = (target: string) =>
      analysisCache.resolve(
        buildAnalysisCacheKey(target, "website"),
        () =>
          analysisQueue.add(
            () => generateSeoAnalysis(target, "website"),
            { priority: plan === "enterprise" },
          ),
      );

    const [pRes, cRes] = await withTimeout(
      Promise.all([runOne(parsed.data.primaryUrl), runOne(parsed.data.competitorUrl)]),
      timeoutMs,
      "Competitor comparison timed out.",
    );

    if (!quotaCtx.isUnlimited && pRes.result.seoScore > 0) {
      recordDailyQuotaUsage(quotaCtx.keys, parsed.data.primaryUrl);
    }

    res.json({
      primary: { url: parsed.data.primaryUrl, ...pRes.result },
      competitor: { url: parsed.data.competitorUrl, ...cRes.result },
    });
  } catch (err: any) {
    if (err instanceof QueueFullError) {
      res.status(503).json({ error: err.message, retryAfter: 30 });
      return;
    }
    res.status(err.message?.includes("timed out") ? 504 : 500).json({ error: err.message || "Comparison failed" });
  }
});

// ======================================================
// LIST ANALYSES
// ======================================================

router.get("/analyses", requireAuth, (req, res) => {
  const analyses = listAnalyses(req.user!.sub).map((a: any) => {
    const result = parseStoredResult(a.result);
    return {
      id: a.id,
      clientRef: a.client_ref || null,
      projectId: a.project_id || null,
      url: a.url,
      type: a.type,
      status: a.status,
      seoScore: result.seoScore ?? a.seo_score,
      aiVisibilityScore: result.aiVisibilityScore ?? null,
      performanceScore: result.performanceScore ?? null,
      pageCount: result.pageCount ?? null,
      issueCount: a.issue_count,
      createdAt: a.created_at,
      completedAt: a.completed_at,
    };
  });
  res.json(analyses);
});

// ======================================================
// GET ANALYSIS DETAIL
// ======================================================

router.get("/analyses/:id", requireAuth, (req, res) => {
  const id = parseInt(req.params.id as string);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid analysis ID" }); return; }
  const record = getAnalysisById(id, req.user!.sub);
  if (!record) { res.status(404).json({ error: "Analysis not found" }); return; }
  res.json(formatAnalysisDetail(record));
});

// ======================================================
// DELETE ANALYSIS
// ======================================================

router.delete("/analyses/:id", requireAuth, (req, res) => {
  const id = parseInt(req.params.id as string);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid analysis ID" }); return; }
  deleteAnalysisRecord(id, req.user!.sub);
  res.status(204).end();
});

// ======================================================
// CREATE ANALYSIS
// ======================================================

router.post("/analyses", optionalAuth, async (req, res): Promise<void> => {
  const parsed = CreateAnalysisBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues.map((i: any) => i.message).join("; ") });
    return;
  }

  // Validate projectId belongs to user when authenticated
  if (parsed.data.projectId != null && req.user) {
    const project = getProjectById(parsed.data.projectId, req.user.sub);
    if (!project) {
      res.status(400).json({ error: "Project not found" });
      return;
    }
  }

  if (parsed.data.type === "website") {
    try {
      await validatePublicUrl(parsed.data.url);
    } catch (err) {
      if (err instanceof UnsafeUrlError) {
        res.status(400).json({ error: err.message });
        return;
      }
      res.status(400).json({ error: "The URL could not be validated." });
      return;
    }
  }

  const quotaCtx = buildQuotaContext(req);
  if (!quotaCtx.isUnlimited) {
    const quota = checkDailyQuota(quotaCtx.keys, FREE_DAILY_LIMIT);
    if (!quota.allowed) {
      res.setHeader("Retry-After", String(quota.retryAfterSeconds));
      res.status(429).json({
        error:
          quotaCtx.plan === "anonymous"
            ? "You've used your 1 free guest analysis for today. Wait 24 hours or upgrade to Pro."
            : "You've reached your 1 analysis per 24 hours limit on the Free plan. Upgrade to Pro for unlimited audits.",
        code: "DAILY_QUOTA_EXCEEDED",
        plan: quotaCtx.plan,
        limit: quota.limit,
        used: quota.used,
        remaining: 0,
        resetsAt: quota.resetsAt,
        retryAfter: quota.retryAfterSeconds,
      });
      return;
    }
  }

  const plan = quotaCtx.plan === "anonymous" ? "free" : quotaCtx.plan;
  const timeoutMs = TIMEOUTS[plan] || 90_000;
  const bypassCache = Boolean((req.body as any)?.refresh === true);
  const runAsync = Boolean((req.body as any)?.async === true);
  const cacheKey = buildAnalysisCacheKey(parsed.data.url, parsed.data.type);
  const bodyClientRef =
    typeof (req.body as any)?.clientRef === "string"
      ? (req.body as any).clientRef.trim().slice(0, 128)
      : undefined;

  const executeAndFinalize = async (onProgress?: AnalysisStageCallback) => {
    const { result, cacheStatus, cachedAt, ageSeconds } = await withTimeout(
      analysisCache.resolve(
        cacheKey,
        () =>
          analysisQueue.add(
            () => generateSeoAnalysis(parsed.data.url, parsed.data.type, onProgress),
            { priority: plan === "enterprise" },
          ),
        { bypassCache },
      ),
      timeoutMs,
      "Analysis request timed out. The target URL may be too slow to audit.",
    );

    const now = new Date().toISOString();
    let updatedQuota: {
      plan: string;
      limit: number | null;
      used: number;
      remaining: number | null;
      resetsAt: string | null;
      retryAfterSeconds: number;
    } = {
      plan: quotaCtx.plan,
      limit: null,
      used: 0,
      remaining: null,
      resetsAt: null,
      retryAfterSeconds: 0,
    };

    if (!quotaCtx.isUnlimited && !result.unsupported && result.seoScore > 0) {
      const q = recordDailyQuotaUsage(quotaCtx.keys, parsed.data.url);
      updatedQuota = {
        plan: quotaCtx.plan,
        limit: q.limit,
        used: q.used,
        remaining: q.remaining,
        resetsAt: q.resetsAt,
        retryAfterSeconds: q.retryAfterSeconds,
      };
    }

    const record = req.user
      ? createAnalysisRecord(
          req.user.sub,
          parsed.data.url,
          parsed.data.type,
          result,
          parsed.data.projectId ?? undefined,
          bodyClientRef,
        )
      : {
          id: Date.now(),
          project_id: null,
          url: parsed.data.url,
          type: parsed.data.type,
          status: "completed",
          issue_count: result.issues.length,
          created_at: now,
          completed_at: now,
        };

    return {
      cacheStatus,
      cachedAt,
      ageSeconds,
      payload: {
        id: record.id,
        clientRef: bodyClientRef || null,
        projectId: record.project_id || null,
        url: record.url,
        type: record.type,
        status: record.status,
        issueCount: record.issue_count,
        createdAt: record.created_at,
        completedAt: record.completed_at,
        quota: updatedQuota,
        cache: { status: cacheStatus, cachedAt, ageSeconds },
        ...result,
      },
    };
  };

  if (runAsync) {
    const job = createAnalysisJob({
      userId: req.user?.sub ?? null,
      url: parsed.data.url,
      type: parsed.data.type,
    });

    void executeAndFinalize((stage, progress, message) => {
      updateAnalysisJobProgress(job.jobId, stage, progress, message);
    })
      .then(({ payload }) => {
        completeAnalysisJob(job.jobId, payload);
      })
      .catch((err: any) => {
        const statusCode =
          err instanceof QueueFullError
            ? 503
            : err?.message?.includes("timed out")
              ? 504
              : 500;
        failAnalysisJob(job.jobId, err?.message || "Analysis failed", statusCode);
      });

    res.status(202).json({
      jobId: job.jobId,
      status: job.status,
      stage: job.stage,
      progress: job.progress,
      message: job.message,
    });
    return;
  }

  const start = Date.now();

  try {
    const stats = analysisQueue.getStats();
    res.setHeader("X-Queue-Depth", String(stats.pending));

    const { payload, cacheStatus, ageSeconds } = await executeAndFinalize();

    const durationMs = Date.now() - start;
    res.setHeader("X-Analysis-Duration-Ms", String(durationMs));
    res.setHeader("X-Cache", cacheStatus);
    if (cacheStatus === "HIT") {
      res.setHeader("X-Cache-Age-Seconds", String(ageSeconds));
    }

    logger.info(
      { url: parsed.data.url, durationMs, cacheStatus, performance: (payload as any).performanceScore },
      "Analysis completed",
    );

    res.status(200).json(payload);
  } catch (err: any) {
    const durationMs = Date.now() - start;

    if (err instanceof QueueFullError) {
      logger.warn({ url: parsed.data.url, queueStats: analysisQueue.getStats() }, "Queue full — rejecting request");
      res.setHeader("Retry-After", "30");
      res.status(503).json({ error: err.message, retryAfter: 30 });
      return;
    }

    if (err.message?.includes("timed out")) {
      logger.error({ url: parsed.data.url, durationMs }, "Analysis timed out");
      res.status(504).json({ error: err.message });
      return;
    }

    logger.error({ url: parsed.data.url, durationMs, error: err.message }, "Analysis failed");
    res.status(500).json({ error: err.message || "Analysis failed" });
  }
});

export default router;
