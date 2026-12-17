import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { v4 as uuidv4 } from "uuid";
import { storage, type Analysis, type Keyword, type Project } from "@/lib/storage";
import { customFetch, ApiError, getBaseUrl } from "@/api/custom-fetch";
import {
  getCurrentUserFromToken,
  getStoredToken,
  hasUnlimitedPlanAccess,
  isAuthenticated,
  isOwnerAccount,
  refreshSession,
} from "@/api/auth";
import {
  getBrowserIdentityHeaders,
  getBrowserSignals,
  getOrCreateDeviceId,
} from "@/lib/browser-quota";

const CLOUD_USER_KEY = "ranklens_cloud_user_id";
const LAST_SYNC_KEY = "ranklens_last_cloud_sync";

export function isCloudSyncEligible(
  plan?: string | null,
  role?: string | null,
  email?: string | null,
): boolean {
  return (
    isOwnerAccount(email) ||
    plan === "pro" ||
    plan === "enterprise" ||
    role === "admin"
  );
}

export function getLastCloudSyncAt(): string | null {
  try {
    return localStorage.getItem(LAST_SYNC_KEY);
  } catch {
    return null;
  }
}

// Helper Query Keys
export const getListProjectsQueryKey = () => ["projects"];
export const getGetProjectQueryKey = (id: string | number) => ["project", id];
export const getListAnalysesQueryKey = (params?: any) => ["analyses", params];
export const getGetAnalysisQueryKey = (id: string | number) => ["analysis", id];
export const getAnalysisQuotaQueryKey = (userId?: string) =>
  userId ? ["analysis-quota", userId] : ["analysis-quota"];
export const getListKeywordsQueryKey = (params?: any) => ["keywords", params];
export const getListRecommendationsQueryKey = (params?: any) => [
  "recommendations",
  params,
];

// --- Projects ---
export function useListProjects(params?: any, options?: any) {
  return useQuery<any[]>({
    queryKey: getListProjectsQueryKey(),
    queryFn: async () => {
      const projects = await storage.projects.getAll();
      const analyses = await storage.analyses.getAll();
      return projects.map((p) => ({
        ...p,
        totalAnalyses: analyses.filter((a) => a.projectId === p.id).length,
        latestScore:
          analyses
            .filter((a) => a.projectId === p.id)
            .sort(
              (a, b) =>
                new Date(b.createdAt).getTime() -
                new Date(a.createdAt).getTime(),
            )[0]?.seoScore || null,
      }));
    },
    ...options?.query,
  });
}

export function useGetProject(id: string | number, options?: any) {
  return useQuery<any>({
    queryKey: getGetProjectQueryKey(id),
    queryFn: async () => {
      const project = await storage.projects.get(String(id));
      if (!project) throw new Error("Not found");
      const analyses = await storage.analyses.getByProjectId(String(id));
      return {
        ...project,
        totalAnalyses: analyses.length,
        latestScore:
          analyses.sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
          )[0]?.seoScore || null,
      };
    },
    ...options?.query,
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation<any, Error, { data: any }>({
    mutationFn: async ({ data }) => {
      const created = await storage.projects.create(data);
      const tokenUser = isAuthenticated() ? getCurrentUserFromToken() : null;
      if (tokenUser && isCloudSyncEligible(tokenUser.plan, tokenUser.role, tokenUser.email)) {
        try {
          const remote = await customFetch<{ id: number }>("/api/projects", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: created.name,
              domain: created.domain || null,
              description: created.description ?? null,
              clientRef: created.id,
            }),
          });
          if (typeof remote?.id === "number") {
            return (
              (await storage.projects.update(created.id, {
                cloudId: remote.id,
                syncedAt: new Date().toISOString(),
              })) ?? created
            );
          }
        } catch {
          // Offline or temporary network failure — syncCloudWorkspace will push later
        }
      }
      return created;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() }),
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation<any, Error, { id: string | number }>({
    mutationFn: async ({ id }) => {
      const existing = await storage.projects.get(String(id));
      await storage.projects.delete(String(id));
      if (existing?.cloudId && isAuthenticated()) {
        try {
          await customFetch(`/api/projects/${existing.cloudId}`, {
            method: "DELETE",
          });
        } catch {
          // Best-effort cloud delete
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
      queryClient.invalidateQueries({ queryKey: getListAnalysesQueryKey() });
    },
  });
}

export type AnalysisQuota = {
  plan: string;
  limit: number | null;
  used: number;
  remaining: number | null;
  resetsAt: string | null;
  retryAfterSeconds: number;
};

export function useAnalysisQuota() {
  const currentUser = getCurrentUserFromToken();
  const unlimited = hasUnlimitedPlanAccess(currentUser);
  const queryKeyId = currentUser?.sub || "guest";

  return useQuery<AnalysisQuota>({
    queryKey: getAnalysisQuotaQueryKey(queryKeyId),
    queryFn: async () => {
      if (unlimited) {
        return {
          plan: isOwnerAccount(currentUser?.email) ? "enterprise" : (currentUser?.plan || "enterprise"),
          limit: null,
          used: 0,
          remaining: null,
          resetsAt: null,
          retryAfterSeconds: 0,
        };
      }
      return await customFetch<AnalysisQuota>("/api/analyses/quota", {
        headers: getBrowserIdentityHeaders(),
      });
    },
    staleTime: unlimited ? 60_000 : 10_000,
    refetchInterval: unlimited ? false : 30_000,
  });
}

// --- Analyses ---
export function useListAnalyses(params?: any, options?: any) {
  return useQuery<any[]>({
    queryKey: getListAnalysesQueryKey(params),
    queryFn: async () => {
      if (params?.projectId) {
        return await storage.analyses.getByProjectId(String(params.projectId));
      }
      return await storage.analyses.getAll();
    },
    ...options?.query,
  });
}

export function useGetAnalysis(id: string | number, options?: any) {
  return useQuery<any>({
    queryKey: getGetAnalysisQueryKey(id),
    queryFn: async () => {
      const analysis = await storage.analyses.get(String(id));
      if (!analysis) throw new Error("Not found");
      const issues = await storage.seoIssues.getByAnalysisId(String(id));
      const recommendations = await storage.recommendations.getByAnalysisId(
        String(id),
      );
      return { ...analysis, issues, recommendations };
    },
    ...options?.query,
  });
}

export function useCreateAnalysis() {
  const queryClient = useQueryClient();
  return useMutation<any, Error, { data: any }>({
    mutationFn: async ({ data }) => {
      const pending = await storage.analyses.create({
        ...data,
        status: "running",
      });
      runBackendAnalysisAndSave(
        data.url,
        data.type,
        pending.id,
        data.projectId ? String(data.projectId) : undefined,
        queryClient,
      );
      return pending;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: getListAnalysesQueryKey() }),
  });
}

type PreviousSnapshot = {
  seoScore: number | null;
  aiScore: number | null;
  issueTitles: string[];
  completedAt: string | null;
};

function normalizeComparableUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "").toLowerCase();
}

async function buildComparison(
  url: string,
  localId: string,
  newIssues: Array<{ title: string }>,
  explicitSnapshot?: PreviousSnapshot | null,
) {
  let prev = explicitSnapshot ?? null;

  if (!prev) {
    const all = await storage.analyses.getAll();
    const target = normalizeComparableUrl(url);
    const match = all
      .filter(
        (a) =>
          a.id !== localId &&
          a.status === "completed" &&
          normalizeComparableUrl(a.url) === target,
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];

    if (match) {
      const priorIssues = await storage.seoIssues.getByAnalysisId(match.id);
      prev = {
        seoScore: match.seoScore ?? null,
        aiScore: match.aiVisibilityScore ?? null,
        issueTitles: priorIssues.map((i) => i.title),
        completedAt: match.completedAt ?? match.createdAt ?? null,
      };
    }
  }

  if (!prev) return null;

  const currentTitles = new Set(newIssues.map((i) => i.title));
  const previousTitles = new Set(prev.issueTitles);
  const resolvedIssues = prev.issueTitles.filter((t) => !currentTitles.has(t));
  const newlyFound = newIssues.map((i) => i.title).filter((t) => !previousTitles.has(t));

  return {
    previousSeoScore: prev.seoScore,
    previousAiScore: prev.aiScore,
    previousIssueCount: prev.issueTitles.length,
    previousCompletedAt: prev.completedAt,
    resolvedIssues,
    newIssues: newlyFound,
  };
}

async function waitForAnalysisJob(
  jobId: string,
  localId: string,
  queryClient?: ReturnType<typeof useQueryClient>,
): Promise<any> {
  const token = getStoredToken();
  const baseUrl = getBaseUrl();
  const streamHeaders: Record<string, string> = {};
  if (token) streamHeaders.Authorization = `Bearer ${token}`;

  const applyProgress = async (stage?: string, progress?: number, message?: string) => {
    await storage.analyses.update(localId, {
      liveStage: stage ?? null,
      liveProgress: typeof progress === "number" ? progress : null,
      liveMessage: message ?? null,
    });
    queryClient?.invalidateQueries({ queryKey: getGetAnalysisQueryKey(localId) });
  };

  try {
    const res = await fetch(`${baseUrl}/api/analyses/jobs/${jobId}/stream`, {
      headers: streamHeaders,
    });
    if (res.ok && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let idx: number;
        while ((idx = buffer.indexOf("\n\n")) !== -1) {
          const chunk = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          for (const line of chunk.split("\n")) {
            if (!line.startsWith("data:")) continue;
            const raw = line.slice(5).trim();
            if (!raw) continue;
            const evt = JSON.parse(raw);
            if (evt.status === "completed" && evt.result) {
              return evt.result;
            }
            if (evt.status === "failed") {
              const err = new Error(evt.error || "Analysis failed") as any;
              err.status = evt.statusCode || 500;
              err.data = { error: evt.error };
              throw err;
            }
            await applyProgress(evt.stage, evt.progress, evt.message);
          }
        }
      }
    }
  } catch (err: any) {
    if (err?.status || err?.data) throw err;
  }

  // Fallback polling if SSE stream closes early or is unsupported
  for (let attempt = 0; attempt < 90; attempt++) {
    const job = await customFetch<{
      status: string;
      stage?: string;
      progress?: number;
      message?: string;
      result?: any;
      error?: string;
      statusCode?: number;
    }>(`/api/analyses/jobs/${jobId}`);

    if (job.status === "completed" && job.result) return job.result;
    if (job.status === "failed") {
      const err = new Error(job.error || "Analysis failed") as any;
      err.status = job.statusCode || 500;
      err.data = { error: job.error };
      throw err;
    }
    await applyProgress(job.stage, job.progress, job.message);
    await new Promise((r) => setTimeout(r, 1500));
  }

  throw new Error("Analysis request timed out.");
}

async function runBackendAnalysisAndSave(
  url: string,
  type: string,
  localId: string,
  localProjectId?: string,
  queryClient?: ReturnType<typeof useQueryClient>,
  previousSnapshot?: PreviousSnapshot | null,
  refresh?: boolean,
) {
  try {
    const project = localProjectId
      ? await storage.projects.get(localProjectId)
      : null;
    const serverProjectId =
      typeof project?.cloudId === "number"
        ? project.cloudId
        : localProjectId && /^\d+$/.test(localProjectId)
          ? Number(localProjectId)
          : undefined;

    const body: Record<string, unknown> = {
      url,
      type,
      async: true,
      clientRef: localId,
      clientDeviceId: getOrCreateDeviceId(),
      clientSignals: getBrowserSignals(),
    };
    if (serverProjectId !== undefined) body.projectId = serverProjectId;
    if (refresh) body.refresh = true;
    const initialRes: any = await customFetch("/api/analyses", {
      method: "POST",
      body: JSON.stringify(body),
      headers: {
        "Content-Type": "application/json",
        ...getBrowserIdentityHeaders(),
      },
    });

    const result =
      initialRes?.jobId && initialRes?.status !== "completed"
        ? await waitForAnalysisJob(initialRes.jobId, localId, queryClient)
        : initialRes;

    const analysisData = result.data || result;

    // YouTube / Instagram (and any other not-yet-supported type) come back
    // flagged rather than scored — render a "coming soon" state, never fake data.
    if (analysisData.unsupported) {
      await storage.analyses.update(localId, {
        status: "unsupported",
        message: analysisData.message ?? "This content type is not yet supported.",
        completedAt: new Date().toISOString(),
      });
      return;
    }

    const incomingIssues = Array.isArray(analysisData.issues) ? analysisData.issues : [];
    const comparison = await buildComparison(url, localId, incomingIssues, previousSnapshot);

    await storage.seoIssues.deleteByAnalysisId(localId);
    await storage.recommendations.deleteByAnalysisId(localId);

    await storage.analyses.update(localId, {
      status: "completed",
      cloudId:
        isAuthenticated() && typeof analysisData.id === "number"
          ? analysisData.id
          : null,
      syncedAt:
        isAuthenticated() && typeof analysisData.id === "number"
          ? new Date().toISOString()
          : null,
      seoScore: analysisData.seoScore,
      performanceScore: analysisData.performanceScore,
      accessibilityScore: analysisData.accessibilityScore,
      bestPracticesScore: analysisData.bestPracticesScore,
      issueCount: analysisData.issueCount,
      metaTitle: analysisData.metaTitle,
      metaDescription: analysisData.metaDescription,
      h1Count: analysisData.h1Count,
      h2Count: analysisData.h2Count,
      wordCount: analysisData.wordCount,
      internalLinks: analysisData.internalLinks,
      externalLinks: analysisData.externalLinks,
      imagesMissingAlt: analysisData.imagesMissingAlt,
      pageLoadScore: analysisData.pageLoadScore,
      mobileScore: analysisData.mobileScore,
      pageCount: analysisData.pageCount,
      lcp: analysisData.lcp,
      cls: analysisData.cls,
      fcp: analysisData.fcp,
      tti: analysisData.tti,
      speedIndex: analysisData.speedIndex,
      aiVisibilityScore: analysisData.aiVisibilityScore,
      aiVisibilityInsights: analysisData.aiVisibilityInsights,
      aiVisibilityCategories: analysisData.aiVisibilityCategories,
      aiEngineReadiness: analysisData.aiEngineReadiness,
      actionPlan: analysisData.actionPlan,
      summary: analysisData.summary,
      llmSummary: analysisData.llmSummary,
      crawlHealth: analysisData.crawlHealth ?? null,
      sampledPages: analysisData.sampledPages ?? [],
      aiAssets: analysisData.aiAssets ?? null,
      comparison,
      completedAt: new Date().toISOString(),
    });

    if (analysisData.issues) {
      for (const i of analysisData.issues) {
        await storage.seoIssues.create({ ...i, analysisId: localId });
      }
    }
    if (analysisData.recommendations) {
      for (const r of analysisData.recommendations) {
        await storage.recommendations.create({ ...r, analysisId: localId });
      }
    }
  } catch (err) {
    console.error("Backend analysis failed", err);

    // Surface a precise reason onto the record so the UI can react —
    // e.g. a 429 drives the rate-limit countdown dialog, a 400 explains why.
    let message = "Analysis failed. Please try again.";
    let retryAfter: number | null = null;

    if (err instanceof ApiError) {
      const data = err.data as { error?: string; retryAfter?: number } | null;
      if (err.status === 429) {
        retryAfter = data?.retryAfter ?? 60;
        message = data?.error ?? "Please wait before starting another analysis.";
      } else if (err.status === 400) {
        message = data?.error ?? "The URL could not be analyzed.";
      } else if (data?.error) {
        message = data.error;
      } else if (err.status >= 500) {
        message = "The analysis server encountered an error or is unreachable. Make sure the backend server is running on port 8080.";
      }
    } else if (err instanceof TypeError) {
      message = "Could not connect to the analysis server. Make sure the backend server is running.";
    } else if ((err as any)?.data?.error || (err as any)?.message) {
      message = (err as any)?.data?.error || (err as any).message;
    }

    await storage.analyses.update(localId, { status: "failed", message, retryAfter });
  } finally {
    queryClient?.invalidateQueries({ queryKey: getGetAnalysisQueryKey(localId) });
    queryClient?.invalidateQueries({ queryKey: getListAnalysesQueryKey() });
    queryClient?.invalidateQueries({ queryKey: getAnalysisQuotaQueryKey() });
  }
}

export function useDeleteAnalysis() {
  const queryClient = useQueryClient();
  return useMutation<any, Error, { id: string | number }>({
    mutationFn: async ({ id }) => {
      const existing = await storage.analyses.get(String(id));
      await storage.analyses.delete(String(id));
      if (existing?.cloudId && isAuthenticated()) {
        try {
          await customFetch(`/api/analyses/${existing.cloudId}`, {
            method: "DELETE",
          });
        } catch {
          // Best-effort cloud delete
        }
      }
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: getListAnalysesQueryKey() }),
  });
}

export function useRerunAnalysis() {
  const queryClient = useQueryClient();
  return useMutation<any, Error, { id: string | number }>({
    mutationFn: async ({ id }) => {
      const existing = await storage.analyses.get(String(id));
      if (!existing) throw new Error("Not found");
      const oldIssues = await storage.seoIssues.getByAnalysisId(String(id));
      const snapshot: PreviousSnapshot | null =
        existing.status === "completed"
          ? {
              seoScore: existing.seoScore ?? null,
              aiScore: existing.aiVisibilityScore ?? null,
              issueTitles: oldIssues.map((i) => i.title),
              completedAt: existing.completedAt ?? existing.createdAt ?? null,
            }
          : null;

      await storage.analyses.update(String(id), { status: "running", message: null, retryAfter: null });
      runBackendAnalysisAndSave(
        existing.url,
        existing.type,
        String(id),
        existing.projectId ?? undefined,
        queryClient,
        snapshot,
        true,
      );
      return existing;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: getListAnalysesQueryKey() }),
  });
}

// --- Keywords ---
export function useListKeywords(
  params?: { projectId?: string | number },
  options?: any,
) {
  return useQuery<any[]>({
    queryKey: getListKeywordsQueryKey(params),
    queryFn: async () => {
      if (params?.projectId)
        return await storage.keywords.getByProjectId(String(params.projectId));
      return await storage.keywords.getAll();
    },
    ...options?.query,
  });
}

export function useCreateKeyword() {
  const queryClient = useQueryClient();
  return useMutation<any, Error, { data: any }>({
    mutationFn: async ({ data }) => {
      const localProjectId = String(data.projectId);
      const created = await storage.keywords.create({
        ...data,
        projectId: localProjectId,
      });
      const tokenUser = isAuthenticated() ? getCurrentUserFromToken() : null;
      if (tokenUser && isCloudSyncEligible(tokenUser.plan, tokenUser.role, tokenUser.email)) {
        try {
          const project = await storage.projects.get(localProjectId);
          const remote = await customFetch<{ id: number }>("/api/keywords", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              projectId: project?.cloudId ?? null,
              keyword: created.keyword,
              searchVolume: created.searchVolume ?? null,
              difficulty: created.difficulty ?? null,
              currentRank: created.currentRank ?? null,
              clientRef: created.id,
            }),
          });
          if (typeof remote?.id === "number") {
            return (
              (await storage.keywords.update(created.id, {
                cloudId: remote.id,
                syncedAt: new Date().toISOString(),
              })) ?? created
            );
          }
        } catch {
          // Sync will retry automatically
        }
      }
      return created;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: getListKeywordsQueryKey() }),
  });
}

export function useDeleteKeyword() {
  const queryClient = useQueryClient();
  return useMutation<any, Error, { id: string | number }>({
    mutationFn: async ({ id }) => {
      const existing = await storage.keywords.get(String(id));
      await storage.keywords.delete(String(id));
      if (existing?.cloudId && isAuthenticated()) {
        try {
          await customFetch(`/api/keywords/${existing.cloudId}`, { method: "DELETE" });
        } catch {
          // Best-effort cloud delete
        }
      }
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: getListKeywordsQueryKey() }),
  });
}

export function useGetKeywordHistory(id: string | number, options?: any) {
  return useQuery<any[]>({
    queryKey: ["keywordHistory", id],
    queryFn: async () => {
      const localId = String(id);
      const kw = await storage.keywords.get(localId);
      if (kw?.cloudId && isAuthenticated()) {
        try {
          const rows = await customFetch<Array<{ id: number; rank: number | null; notes?: string | null; recorded_at: string }>>(
            `/api/keywords/${kw.cloudId}/history`,
          );
          if (Array.isArray(rows) && rows.length > 0) {
            await storage.keywordHistory.replaceForKeyword(
              localId,
              rows.map((r) => ({ rank: r.rank, notes: r.notes ?? null, recordedAt: r.recorded_at })),
            );
          }
        } catch {
          // Fall back to local IndexedDB history
        }
      }
      return await storage.keywordHistory.getByKeywordId(localId);
    },
    ...options?.query,
  });
}

export function useCheckKeyword() {
  const queryClient = useQueryClient();
  return useMutation<any, Error, { id: string | number; rank?: number | null; notes?: string }>({
    mutationFn: async ({ id, rank, notes }) => {
      const localId = String(id);
      const kw = await storage.keywords.get(localId);
      if (!kw) throw new Error("Keyword not found");

      if (kw.cloudId && isAuthenticated()) {
        const res = await customFetch<{
          keyword: { current_rank: number | null; previous_rank: number | null; trend: string };
          history: Array<{ rank: number | null; notes?: string | null; recorded_at: string }>;
        }>(`/api/keywords/${kw.cloudId}/check`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rank: rank ?? null, notes }),
        });

        await storage.keywords.update(localId, {
          currentRank: res.keyword.current_rank,
          previousRank: res.keyword.previous_rank,
          trend: res.keyword.trend,
        });
        await storage.keywordHistory.replaceForKeyword(
          localId,
          res.history.map((h) => ({ rank: h.rank, notes: h.notes ?? null, recordedAt: h.recorded_at })),
        );
        return res;
      }

      // Offline / guest local rank check logging
      const nextRank = rank ?? kw.currentRank ?? null;
      const prevRank = kw.currentRank ?? null;
      const trend =
        nextRank != null && prevRank != null
          ? nextRank < prevRank
            ? "up"
            : nextRank > prevRank
              ? "down"
              : "stable"
          : "stable";
      await storage.keywords.update(localId, {
        previousRank: prevRank,
        currentRank: nextRank,
        trend,
      });
      await storage.keywordHistory.create({
        keywordId: localId,
        rank: nextRank,
        notes: notes ?? (nextRank != null ? `Logged rank #${nextRank}` : "Checked locally"),
        recordedAt: new Date().toISOString(),
      });
      return { local: true };
    },
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: getListKeywordsQueryKey() });
      queryClient.invalidateQueries({ queryKey: ["keywordHistory", vars.id] });
    },
  });
}

// --- Recommendations ---
export function useListRecommendations(params?: any, options?: any) {
  return useQuery<any[]>({
    queryKey: getListRecommendationsQueryKey(params),
    queryFn: async () => {
      const all = await Promise.all(
        (await storage.analyses.getAll()).map((a) =>
          storage.recommendations.getByAnalysisId(a.id),
        ),
      );
      return all.flat();
    },
    ...options?.query,
  });
}

export function useDismissRecommendation() {
  const queryClient = useQueryClient();
  return useMutation<any, Error, { id: string | number }>({
    mutationFn: async ({ id }) => {
      await storage.recommendations.update(String(id), { dismissed: true });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: getListRecommendationsQueryKey(),
      });
      queryClient.invalidateQueries({ queryKey: ["dashboardSummary"] });
    },
  });
}

// --- Dashboard & Aggregates ---
export function useGetDashboardSummary() {
  return useQuery<any>({
    queryKey: ["dashboardSummary"],
    queryFn: async (): Promise<any> => {
      const projects = await storage.projects.getAll();
      const analyses = await storage.analyses.getAll();
      const keywords = await storage.keywords.getAll();
      const completed = analyses.filter((a) => a.status === "completed");
      const avgSeoScore = completed.length
        ? Math.round(
            completed.reduce((acc, a) => acc + (a.seoScore || 0), 0) /
              completed.length,
          )
        : null;

      const withAi = completed.filter((a) => a.aiVisibilityScore != null);
      const avgAiVisibility = withAi.length
        ? Math.round(
            withAi.reduce((acc, a) => acc + (a.aiVisibilityScore || 0), 0) /
              withAi.length,
          )
        : null;

      let criticalIssues = 0;
      for (const a of completed) {
        const issues = await storage.seoIssues.getByAnalysisId(a.id);
        criticalIssues += issues.filter(
          (i) => i.severity === "critical",
        ).length;
      }

      const allRecs = await Promise.all(
        completed.map((a) => storage.recommendations.getByAnalysisId(a.id)),
      );
      const pendingRecs = allRecs.flat().filter((r) => !r.dismissed).length;

      return {
        totalProjects: projects.length,
        totalAnalyses: analyses.length,
        totalKeywords: keywords.length,
        avgSeoScore,
        avgAiVisibility,
        criticalIssues,
        pendingAnalyses: analyses.filter(
          (a) => a.status === "running" || a.status === "queued",
        ).length,
        topPerformingProject: projects.length > 0 ? projects[0].name : "N/A",
        recommendationsPending: pendingRecs,
      };
    },
  });
}

export function useGetScoreTrend() {
  return useQuery<any[]>({
    queryKey: ["scoreTrend"],
    queryFn: async (): Promise<any[]> => {
      const analyses = await storage.analyses.getAll();
      const completed = analyses
        .filter((a) => a.status === "completed" && a.seoScore != null)
        .sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        );

      return completed.map((a) => ({
        date: new Date(a.createdAt).toLocaleDateString(),
        score: a.seoScore || 0,
        projectName: "Analysis",
      }));
    },
  });
}

export function useGetRecentActivity() {
  return useQuery<any[]>({
    queryKey: ["recentActivity"],
    queryFn: async (): Promise<any[]> => {
      const analyses = await storage.analyses.getAll();
      const keywords = await storage.keywords.getAll();

      const activity = [
        ...analyses.map((a) => ({
          id: a.id,
          type: "analysis",
          description: `Analyzed ${a.url}`,
          createdAt: a.createdAt,
        })),
        ...keywords.map((k) => ({
          id: k.id,
          type: "keyword",
          description: `Added keyword: ${k.keyword}`,
          createdAt: k.createdAt,
        })),
      ].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );

      return activity.slice(0, 10);
    },
  });
}

export function useGetIssueBreakdown() {
  return useQuery<any[]>({
    queryKey: ["issueBreakdown"],
    queryFn: async (): Promise<any[]> => {
      const analyses = await storage.analyses.getAll();
      const allIssues: any[] = [];
      for (const a of analyses) {
        const issues = await storage.seoIssues.getByAnalysisId(a.id);
        allIssues.push(...issues);
      }

      const counts: Record<string, { count: number; severity: string }> = {};
      allIssues.forEach((i) => {
        if (!counts[i.category]) {
          counts[i.category] = { count: 0, severity: i.severity };
        }
        counts[i.category].count++;
      });

      return Object.entries(counts).map(([category, data]) => ({
        category,
        count: data.count,
        severity: data.severity,
      }));
    },
  });
}

// ======================================================
// PRO ACCOUNT CLOUD WORKSPACE SYNC
// ======================================================

export interface CloudSyncResult {
  syncEnabled: boolean;
  synced: boolean;
  plan: string;
  pushedProjects: number;
  pushedAnalyses: number;
  pulledProjects: number;
  pulledAnalyses: number;
  syncedAt: string | null;
}

let activeSyncPromise: Promise<CloudSyncResult> | null = null;

async function clearSyncedDataForUserSwitch() {
  const existingProjects = await storage.projects.getAll();
  for (const p of existingProjects) {
    if (p.cloudId != null) await storage.projects.delete(p.id);
  }
  const existingAnalyses = await storage.analyses.getAll();
  for (const a of existingAnalyses) {
    if (a.cloudId != null) await storage.analyses.delete(a.id);
  }
}

async function buildSyncAnalysisPayload(a: Analysis) {
  const issues = await storage.seoIssues.getByAnalysisId(a.id);
  const recommendations = await storage.recommendations.getByAnalysisId(a.id);
  return {
    seoScore: a.seoScore ?? 0,
    performanceScore: a.performanceScore ?? null,
    accessibilityScore: a.accessibilityScore ?? null,
    bestPracticesScore: a.bestPracticesScore ?? null,
    metaTitle: a.metaTitle ?? null,
    metaDescription: a.metaDescription ?? null,
    h1Count: a.h1Count ?? null,
    h2Count: a.h2Count ?? null,
    wordCount: a.wordCount ?? null,
    internalLinks: a.internalLinks ?? null,
    externalLinks: a.externalLinks ?? null,
    imagesMissingAlt: a.imagesMissingAlt ?? null,
    pageLoadScore: a.pageLoadScore ?? null,
    mobileScore: a.mobileScore ?? null,
    pageCount: a.pageCount ?? null,
    lcp: a.lcp ?? null,
    cls: a.cls ?? null,
    fcp: a.fcp ?? null,
    tti: a.tti ?? null,
    speedIndex: a.speedIndex ?? null,
    aiVisibilityScore: a.aiVisibilityScore ?? null,
    aiVisibilityInsights: a.aiVisibilityInsights ?? null,
    aiVisibilityCategories: a.aiVisibilityCategories ?? null,
    aiEngineReadiness: a.aiEngineReadiness ?? null,
    actionPlan: a.actionPlan ?? [],
    summary: a.summary ?? null,
    llmSummary: a.llmSummary ?? null,
    crawlHealth: a.crawlHealth ?? null,
    sampledPages: a.sampledPages ?? [],
    aiAssets: a.aiAssets ?? null,
    comparison: a.comparison ?? null,
    issues: issues.map(({ id: _id, analysisId: _aid, createdAt: _ca, ...rest }) => rest),
    recommendations: recommendations.map(({ id: _id, analysisId: _aid, createdAt: _ca, ...rest }) => rest),
  };
}

async function runCloudSync(
  queryClient?: ReturnType<typeof useQueryClient>,
): Promise<CloudSyncResult> {
  if (!isAuthenticated()) {
    return {
      syncEnabled: false,
      synced: false,
      plan: "anonymous",
      pushedProjects: 0,
      pushedAnalyses: 0,
      pulledProjects: 0,
      pulledAnalyses: 0,
      syncedAt: null,
    };
  }

  const refreshed = await refreshSession();
  const user = refreshed?.user ?? getCurrentUserFromToken();
  const userId = refreshed?.user?.id ?? getCurrentUserFromToken()?.sub ?? "";
  const email = refreshed?.user?.email ?? getCurrentUserFromToken()?.email ?? "";
  const plan = isOwnerAccount(email) ? "enterprise" : (user?.plan ?? "free");
  const role = isOwnerAccount(email) ? "admin" : (user?.role ?? "user");

  try {
    const prevUserId = localStorage.getItem(CLOUD_USER_KEY);
    if (prevUserId && userId && prevUserId !== userId) {
      await clearSyncedDataForUserSwitch();
    }
    if (userId) localStorage.setItem(CLOUD_USER_KEY, userId);
  } catch {
    // Ignore localStorage access errors
  }

  if (!isCloudSyncEligible(plan, role, email)) {
    queryClient?.invalidateQueries({ queryKey: getAnalysisQuotaQueryKey() });
    return {
      syncEnabled: false,
      synced: false,
      plan,
      pushedProjects: 0,
      pushedAnalyses: 0,
      pulledProjects: 0,
      pulledAnalyses: 0,
      syncedAt: null,
    };
  }

  const nowIso = new Date().toISOString();
  const localProjects = await storage.projects.getAll();
  const localAnalyses = await storage.analyses.getAll();
  const localKeywords = await storage.keywords.getAll();
  const localProjectById = new Map<string, Project>(
    localProjects.map((p) => [p.id, p]),
  );

  const unsyncedProjects = localProjects.filter((p) => p.cloudId == null);
  const unsyncedAnalyses = localAnalyses.filter(
    (a) => a.cloudId == null && a.status === "completed",
  );
  const unsyncedKeywords = localKeywords.filter((k) => k.cloudId == null);

  let pushedProjects = 0;
  let pushedAnalyses = 0;

  if (unsyncedProjects.length > 0 || unsyncedAnalyses.length > 0 || unsyncedKeywords.length > 0) {
    const analysesPayload = await Promise.all(
      unsyncedAnalyses.map(async (a) => {
        const linkedProject = a.projectId ? localProjectById.get(a.projectId) : null;
        return {
          clientRef: a.id,
          projectClientRef: linkedProject?.id ?? null,
          projectId: linkedProject?.cloudId ?? null,
          url: a.url,
          type: a.type,
          status: a.status,
          result: await buildSyncAnalysisPayload(a),
          createdAt: a.createdAt,
          completedAt: a.completedAt ?? null,
        };
      }),
    );

    const pushRes = await customFetch<{
      synced: boolean;
      projectMap: Record<string, number>;
      analysisMap: Record<string, number>;
      keywordMap?: Record<string, number>;
    }>("/api/sync/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projects: unsyncedProjects.map((p) => ({
          clientRef: p.id,
          name: p.name,
          domain: p.domain || null,
          description: p.description ?? null,
          createdAt: p.createdAt,
        })),
        analyses: analysesPayload,
        keywords: unsyncedKeywords.map((k) => {
          const linkedProject = k.projectId ? localProjectById.get(k.projectId) : null;
          return {
            clientRef: k.id,
            projectClientRef: linkedProject?.id ?? null,
            projectId: linkedProject?.cloudId ?? null,
            keyword: k.keyword,
            currentRank: k.currentRank ?? null,
            previousRank: k.previousRank ?? null,
            searchVolume: k.searchVolume ?? null,
            difficulty: k.difficulty ?? null,
            trend: k.trend ?? "stable",
            createdAt: k.createdAt,
          };
        }),
      }),
    });

    for (const [ref, cloudId] of Object.entries(pushRes.projectMap || {})) {
      await storage.projects.update(ref, { cloudId, syncedAt: nowIso });
      pushedProjects++;
    }
    for (const [ref, cloudId] of Object.entries(pushRes.analysisMap || {})) {
      await storage.analyses.update(ref, { cloudId, syncedAt: nowIso });
      pushedAnalyses++;
    }
    for (const [ref, cloudId] of Object.entries(pushRes.keywordMap || {})) {
      await storage.keywords.update(ref, { cloudId, syncedAt: nowIso });
    }
  }

  const state = await customFetch<{
    syncEnabled: boolean;
    plan: string;
    projects: Array<{
      id: number;
      client_ref?: string | null;
      name: string;
      domain?: string | null;
      description?: string | null;
      created_at: string;
    }>;
    analyses: Array<any>;
    keywords?: Array<any>;
  }>("/api/sync/state");

  if (!state.syncEnabled) {
    return {
      syncEnabled: false,
      synced: false,
      plan: state.plan,
      pushedProjects,
      pushedAnalyses,
      pulledProjects: 0,
      pulledAnalyses: 0,
      syncedAt: null,
    };
  }

  const latestProjects = await storage.projects.getAll();
  const latestAnalyses = await storage.analyses.getAll();
  const serverProjToLocalId = new Map<number, string>();
  const serverProjectIds = new Set<number>(state.projects.map((p) => p.id));
  const serverAnalysisIds = new Set<number>(state.analyses.map((a) => a.id));

  let pulledProjects = 0;
  let pulledAnalyses = 0;

  for (const sp of state.projects) {
    const match = latestProjects.find(
      (lp) => lp.cloudId === sp.id || (sp.client_ref && lp.id === sp.client_ref),
    );
    if (match) {
      if (match.cloudId !== sp.id) {
        await storage.projects.update(match.id, { cloudId: sp.id, syncedAt: nowIso });
      }
      serverProjToLocalId.set(sp.id, match.id);
    } else {
      const localId = sp.client_ref || uuidv4();
      const hydrated: Project = {
        id: localId,
        name: sp.name,
        domain: sp.domain || "",
        description: sp.description ?? null,
        cloudId: sp.id,
        syncedAt: nowIso,
        createdAt: sp.created_at || nowIso,
        updatedAt: nowIso,
      };
      await storage.projects.put(hydrated);
      serverProjToLocalId.set(sp.id, hydrated.id);
      pulledProjects++;
    }
  }

  // Remove previously synced projects deleted on another device
  for (const lp of latestProjects) {
    if (lp.cloudId != null && !serverProjectIds.has(lp.cloudId)) {
      await storage.projects.delete(lp.id);
    }
  }

  for (const sa of state.analyses) {
    const match = latestAnalyses.find(
      (la) => la.cloudId === sa.id || (sa.clientRef && la.id === sa.clientRef),
    );
    const localProjId = sa.projectId
      ? serverProjToLocalId.get(sa.projectId) ?? null
      : null;

    if (match) {
      if (match.cloudId !== sa.id || match.projectId !== localProjId) {
        await storage.analyses.update(match.id, {
          cloudId: sa.id,
          projectId: localProjId ?? match.projectId ?? null,
          syncedAt: nowIso,
        });
      }
    } else {
      const localId = sa.clientRef || uuidv4();
      const hydrated: Analysis = {
        id: localId,
        projectId: localProjId,
        cloudId: sa.id,
        syncedAt: nowIso,
        url: sa.url,
        type: sa.type || "website",
        status: sa.status || "completed",
        seoScore: sa.seoScore ?? null,
        performanceScore: sa.performanceScore ?? null,
        accessibilityScore: sa.accessibilityScore ?? null,
        bestPracticesScore: sa.bestPracticesScore ?? null,
        issueCount: sa.issueCount ?? (sa.issues?.length ?? 0),
        metaTitle: sa.metaTitle ?? null,
        metaDescription: sa.metaDescription ?? null,
        h1Count: sa.h1Count ?? null,
        h2Count: sa.h2Count ?? null,
        wordCount: sa.wordCount ?? null,
        internalLinks: sa.internalLinks ?? null,
        externalLinks: sa.externalLinks ?? null,
        imagesMissingAlt: sa.imagesMissingAlt ?? null,
        pageLoadScore: sa.pageLoadScore ?? null,
        mobileScore: sa.mobileScore ?? null,
        pageCount: sa.pageCount ?? null,
        lcp: sa.lcp ?? null,
        cls: sa.cls ?? null,
        fcp: sa.fcp ?? null,
        tti: sa.tti ?? null,
        speedIndex: sa.speedIndex ?? null,
        aiVisibilityScore: sa.aiVisibilityScore ?? null,
        aiVisibilityInsights: sa.aiVisibilityInsights ?? null,
        aiVisibilityCategories: sa.aiVisibilityCategories ?? null,
        aiEngineReadiness: sa.aiEngineReadiness ?? null,
        actionPlan: sa.actionPlan ?? [],
        summary: sa.summary ?? null,
        llmSummary: sa.llmSummary ?? null,
        crawlHealth: sa.crawlHealth ?? null,
        sampledPages: sa.sampledPages ?? [],
        aiAssets: sa.aiAssets ?? null,
        comparison: sa.comparison ?? null,
        createdAt: sa.createdAt || nowIso,
        completedAt: sa.completedAt ?? sa.createdAt ?? nowIso,
      };
      await storage.analyses.put(hydrated);
      if (Array.isArray(sa.issues)) {
        for (const issue of sa.issues) {
          await storage.seoIssues.create({ ...issue, analysisId: localId });
        }
      }
      if (Array.isArray(sa.recommendations)) {
        for (const rec of sa.recommendations) {
          await storage.recommendations.create({ ...rec, analysisId: localId });
        }
      }
      pulledAnalyses++;
    }
  }

  // Remove previously synced analyses deleted on another device
  for (const la of latestAnalyses) {
    if (la.cloudId != null && !serverAnalysisIds.has(la.cloudId)) {
      await storage.analyses.delete(la.id);
    }
  }

  // Pull & merge synced keywords
  const latestKeywords = await storage.keywords.getAll();
  const serverKeywords = Array.isArray(state.keywords) ? state.keywords : [];
  const serverKeywordIds = new Set<number>(serverKeywords.map((k: any) => k.id));
  for (const sk of serverKeywords) {
    const match = latestKeywords.find(
      (lk) => lk.cloudId === sk.id || (sk.client_ref && lk.id === sk.client_ref),
    );
    const localProjId = sk.project_id
      ? serverProjToLocalId.get(sk.project_id) ?? ""
      : "";
    if (match) {
      await storage.keywords.update(match.id, {
        cloudId: sk.id,
        currentRank: sk.current_rank ?? match.currentRank ?? null,
        previousRank: sk.previous_rank ?? match.previousRank ?? null,
        trend: sk.trend ?? match.trend ?? "stable",
        syncedAt: nowIso,
      });
    } else {
      const localId = sk.client_ref || uuidv4();
      const hydratedKw: Keyword = {
        id: localId,
        projectId: localProjId,
        cloudId: sk.id,
        syncedAt: nowIso,
        keyword: sk.keyword,
        currentRank: sk.current_rank ?? null,
        previousRank: sk.previous_rank ?? null,
        searchVolume: sk.search_volume ?? null,
        difficulty: sk.difficulty ?? null,
        trend: sk.trend ?? "stable",
        createdAt: sk.created_at || nowIso,
        updatedAt: sk.updated_at || nowIso,
      };
      await storage.keywords.put(hydratedKw);
    }
  }
  for (const lk of latestKeywords) {
    if (lk.cloudId != null && !serverKeywordIds.has(lk.cloudId)) {
      await storage.keywords.delete(lk.id);
    }
  }

  try {
    localStorage.setItem(LAST_SYNC_KEY, nowIso);
  } catch {
    // Ignore storage errors
  }

  if (queryClient) {
    queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListAnalysesQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListKeywordsQueryKey() });
    queryClient.invalidateQueries({ queryKey: ["dashboardSummary"] });
    queryClient.invalidateQueries({ queryKey: ["scoreTrend"] });
    queryClient.invalidateQueries({ queryKey: ["recentActivity"] });
    queryClient.invalidateQueries({ queryKey: ["issueBreakdown"] });
    queryClient.invalidateQueries({ queryKey: ["latest-analysis"] });
    queryClient.invalidateQueries({ queryKey: getAnalysisQuotaQueryKey() });
  }

  return {
    syncEnabled: true,
    synced: true,
    plan: state.plan,
    pushedProjects,
    pushedAnalyses,
    pulledProjects,
    pulledAnalyses,
    syncedAt: nowIso,
  };
}

export function syncCloudWorkspace(
  queryClient?: ReturnType<typeof useQueryClient>,
): Promise<CloudSyncResult> {
  if (activeSyncPromise) return activeSyncPromise;
  activeSyncPromise = runCloudSync(queryClient).finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}

export function useSyncWorkspace() {
  const queryClient = useQueryClient();
  return useMutation<CloudSyncResult, Error, void>({
    mutationFn: () => syncCloudWorkspace(queryClient),
  });
}

export function useShareAnalysis() {
  const queryClient = useQueryClient();
  return useMutation<
    { token: string; shareUrl: string },
    Error,
    { id: string }
  >({
    mutationFn: async ({ id }) => {
      const analysis = await storage.analyses.get(id);
      if (!analysis) throw new Error("Analysis not found");
      if (analysis.shareToken) {
        return {
          token: analysis.shareToken,
          shareUrl: `${window.location.origin}/r/${analysis.shareToken}`,
        };
      }
      const issues = await storage.seoIssues.getByAnalysisId(id);
      const recommendations = await storage.recommendations.getByAnalysisId(id);
      const created = await customFetch<{ token: string }>("/api/shared", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: analysis.url,
          title: analysis.metaTitle || analysis.url,
          report: { ...analysis, issues, recommendations },
        }),
      });
      await storage.analyses.update(id, { shareToken: created.token });
      queryClient.invalidateQueries({ queryKey: getGetAnalysisQueryKey(id) });
      return {
        token: created.token,
        shareUrl: `${window.location.origin}/r/${created.token}`,
      };
    },
  });
}

export function useCompareAnalysis() {
  return useMutation<
    { primary: any; competitor: any },
    Error,
    { primaryUrl: string; competitorUrl: string }
  >({
    mutationFn: async ({ primaryUrl, competitorUrl }) => {
      return await customFetch<{ primary: any; competitor: any }>(
        "/api/analyses/compare",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...getBrowserIdentityHeaders(),
          },
          body: JSON.stringify({
            primaryUrl,
            competitorUrl,
            clientDeviceId: getOrCreateDeviceId(),
            clientSignals: getBrowserSignals(),
          }),
        },
      );
    },
  });
}
