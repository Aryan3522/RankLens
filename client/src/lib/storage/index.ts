import localforage from "localforage";
import { z } from "zod";
import { v4 as uuidv4 } from "uuid";

// Define strict types replacing DB schema
export type AnalysisType = "website" | "youtube" | "instagram";
export type AnalysisStatus = "pending" | "queued" | "running" | "completed" | "failed" | "unsupported";

export type AiCategoryStatus = "strong" | "moderate" | "weak";

export interface AiCategory {
  id: string;
  label: string;
  score: number;
  points: number;
  maxPoints: number;
  weight: number;
  status: AiCategoryStatus;
  whatItMeans: string;
  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
}

export interface AiEngineReadiness {
  engine: string;
  score: number;
  status: AiCategoryStatus;
  note: string;
}

export interface ActionItem {
  priority: "critical" | "important" | "nice-to-have";
  title: string;
  steps: string[];
  estimatedImpact: number;
  category: string;
}

export interface AnalysisSummary {
  headline: string;
  criticalCount: number;
  topActions: string[];
}

export interface LlmEnhancement {
  executiveSummary: string;
  entityGaps: string[];
  recommendations: { title: string; detail: string; priority: "high" | "medium" | "low" }[];
}

export interface CrawlHealth {
  robotsTxtFound: boolean;
  robotsBlocksAll: boolean;
  blockedAiBots: string[];
  sitemapFound: boolean;
  sitemapUrlCount: number;
  sitemapUrl: string | null;
}

export interface SampledPageSummary {
  url: string;
  status: number;
  title: string | null;
  h1Count: number;
  wordCount: number;
}

export interface AnalysisComparison {
  previousSeoScore: number | null;
  previousAiScore: number | null;
  previousIssueCount: number;
  previousCompletedAt: string | null;
  resolvedIssues: string[];
  newIssues: string[];
}

export interface AiAssets {
  llmsTxt: string;
  organizationJsonLd: string;
  faqJsonLd: string;
  headMetaSnippet: string;
  detectedSchemaTypes: string[];
  sameAsLinks: string[];
}

export interface Project {
  id: string; // Changed from number to UUID string for local generation
  name: string;
  domain: string;
  description?: string | null;
  cloudId?: number | null;
  syncedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Analysis {
  id: string; // Changed to UUID
  projectId?: string | null;
  cloudId?: number | null;
  syncedAt?: string | null;
  url: string;
  type: AnalysisType;
  status: AnalysisStatus;
  seoScore?: number | null;
  performanceScore?: number | null;
  accessibilityScore?: number | null;
  bestPracticesScore?: number | null;
  issueCount?: number | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  h1Count?: number | null;
  h2Count?: number | null;
  wordCount?: number | null;
  internalLinks?: number | null;
  externalLinks?: number | null;
  imagesMissingAlt?: number | null;
  pageLoadScore?: number | null;
  mobileScore?: number | null;
  pageCount?: number | null;
  lcp?: string | null;
  cls?: string | null;
  fcp?: string | null;
  tti?: string | null;
  speedIndex?: string | null;
  aiVisibilityScore?: number | null;
  aiVisibilityInsights?: {
    strengths: string[];
    weaknesses: string[];
    recommendations: string[];
  } | null;
  aiVisibilityCategories?: AiCategory[] | null;
  aiEngineReadiness?: AiEngineReadiness[] | null;
  actionPlan?: ActionItem[] | null;
  summary?: AnalysisSummary | null;
  llmSummary?: LlmEnhancement | null;
  crawlHealth?: CrawlHealth | null;
  sampledPages?: SampledPageSummary[] | null;
  aiAssets?: AiAssets | null;
  comparison?: AnalysisComparison | null;
  message?: string | null;
  liveStage?: string | null;
  liveProgress?: number | null;
  liveMessage?: string | null;
  shareToken?: string | null;
  /** Seconds to wait before retrying — set when the server returns 429. */
  retryAfter?: number | null;
  createdAt: string;
  completedAt?: string | null;
}

export interface Keyword {
  id: string; // Changed to UUID
  projectId: string;
  cloudId?: number | null;
  syncedAt?: string | null;
  keyword: string;
  currentRank?: number | null;
  previousRank?: number | null;
  searchVolume?: number | null;
  difficulty?: number | null;
  trend?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KeywordRankHistory {
  id: string;
  keywordId: string;
  rank?: number | null;
  notes?: string | null;
  recordedAt: string;
}

export interface SeoIssue {
  id: string;
  analysisId: string;
  category: string;
  severity: "info" | "warning" | "error" | "critical";
  title: string;
  description: string;
  affectedUrl?: string | null;
  element?: string | null;
  lineNumber?: number | null;
  fixExample?: string | null;
  helpUrl?: string | null;
  createdAt: string;
}

export interface Recommendation {
  id: string;
  analysisId: string;
  priority: "low" | "medium" | "high";
  category: string;
  title: string;
  description: string;
  estimatedImpact: number;
  dismissed: boolean;
  createdAt: string;
}

// ---------------------------------------------------------
// Storage Configuration & Instances
// ---------------------------------------------------------

// We use indexedDB via localforage for scalable, async storage.
localforage.config({
  name: 'RankLensLocal',
  storeName: 'ranklens_data',
  description: 'Local first storage for RankLens application'
});

const projectsStore = localforage.createInstance({ name: "projects" });
const analysesStore = localforage.createInstance({ name: "analyses" });
const keywordsStore = localforage.createInstance({ name: "keywords" });
const keywordHistoryStore = localforage.createInstance({ name: "keywordHistory" });
const seoIssuesStore = localforage.createInstance({ name: "seoIssues" });
const recommendationsStore = localforage.createInstance({ name: "recommendations" });

// ---------------------------------------------------------
// Generic CRUD Operations
// ---------------------------------------------------------

async function getAll<T>(store: LocalForage): Promise<T[]> {
  const items: T[] = [];
  await store.iterate((value: T) => {
    items.push(value);
  });
  return items;
}

async function getById<T>(store: LocalForage, id: string): Promise<T | null> {
  return await store.getItem<T>(id);
}

async function create<T extends { id: string }>(store: LocalForage, item: Omit<T, "id" | "createdAt" | "updatedAt">): Promise<T> {
  const now = new Date().toISOString();
  const newItem = {
    ...item,
    id: uuidv4(),
    createdAt: now,
    updatedAt: now,
  } as unknown as T;
  
  await store.setItem(newItem.id, newItem);
  return newItem;
}

async function update<T extends { id: string, updatedAt?: string }>(store: LocalForage, id: string, updates: Partial<T>): Promise<T | null> {
  const existing = await store.getItem<T>(id);
  if (!existing) return null;

  const updatedItem = {
    ...existing,
    ...updates,
    updatedAt: new Date().toISOString(),
  };

  await store.setItem(id, updatedItem);
  return updatedItem;
}

async function remove(store: LocalForage, id: string): Promise<void> {
  await store.removeItem(id);
}

// ---------------------------------------------------------
// Specific Store Methods
// ---------------------------------------------------------

export const storage = {
  projects: {
    getAll: () => getAll<Project>(projectsStore),
    get: (id: string) => getById<Project>(projectsStore, id),
    create: (data: Omit<Project, "id" | "createdAt" | "updatedAt">) => create<Project>(projectsStore, data),
    put: async (item: Project) => {
      await projectsStore.setItem(item.id, item);
      return item;
    },
    update: (id: string, data: Partial<Project>) => update<Project>(projectsStore, id, data),
    delete: async (id: string) => {
      await remove(projectsStore, id);
      // Cascading deletes
      const analyses = await getAll<Analysis>(analysesStore);
      for(const a of analyses) {
        if(a.projectId === id) await storage.analyses.delete(a.id);
      }
      const keywords = await getAll<Keyword>(keywordsStore);
      for(const k of keywords) {
        if(k.projectId === id) await storage.keywords.delete(k.id);
      }
    }
  },
  analyses: {
    getAll: () => getAll<Analysis>(analysesStore),
    getByProjectId: async (projectId: string) => {
      const all = await getAll<Analysis>(analysesStore);
      return all.filter(a => a.projectId === projectId);
    },
    get: (id: string) => getById<Analysis>(analysesStore, id),
    create: (data: Omit<Analysis, "id" | "createdAt" | "completedAt">) => {
       const now = new Date().toISOString();
       const newItem = { ...data, id: uuidv4(), createdAt: now } as Analysis;
       if (data.status === 'completed') { newItem.completedAt = now; }
       return analysesStore.setItem(newItem.id, newItem).then(() => newItem);
    },
    put: async (item: Analysis) => {
      await analysesStore.setItem(item.id, item);
      return item;
    },
    update: (id: string, data: Partial<Analysis>) => update<Analysis>(analysesStore, id, data),
    delete: async (id: string) => {
      await remove(analysesStore, id);
      // Cascade to issues and recommendations
      const issues = await getAll<SeoIssue>(seoIssuesStore);
      for(const i of issues) {
        if(i.analysisId === id) await remove(seoIssuesStore, i.id);
      }
      const recs = await getAll<Recommendation>(recommendationsStore);
      for(const r of recs) {
         if(r.analysisId === id) await remove(recommendationsStore, r.id);
      }
    }
  },
  keywords: {
     getAll: () => getAll<Keyword>(keywordsStore),
     getByProjectId: async (projectId: string) => {
        const all = await getAll<Keyword>(keywordsStore);
        return all.filter(k => k.projectId === projectId);
     },
     get: (id: string) => getById<Keyword>(keywordsStore, id),
     create: (data: Omit<Keyword, "id" | "createdAt" | "updatedAt">) => create<Keyword>(keywordsStore, data),
     put: async (item: Keyword) => {
       await keywordsStore.setItem(item.id, item);
       return item;
     },
     update: (id: string, data: Partial<Keyword>) => update<Keyword>(keywordsStore, id, data),
     delete: async (id: string) => {
       await remove(keywordsStore, id);
       const history = await getAll<KeywordRankHistory>(keywordHistoryStore);
       for(const h of history) {
          if(h.keywordId === id) await remove(keywordHistoryStore, h.id);
       }
     }
  },
  keywordHistory: {
    getByKeywordId: async (keywordId: string) => {
      const all = await getAll<KeywordRankHistory>(keywordHistoryStore);
      return all
        .filter((h) => h.keywordId === keywordId)
        .sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime());
    },
    create: async (data: Omit<KeywordRankHistory, "id">) => {
      const item = { ...data, id: uuidv4() } as KeywordRankHistory;
      await keywordHistoryStore.setItem(item.id, item);
      return item;
    },
    replaceForKeyword: async (keywordId: string, rows: Array<{ rank?: number | null; notes?: string | null; recordedAt: string }>) => {
      const existing = await getAll<KeywordRankHistory>(keywordHistoryStore);
      for (const h of existing) {
        if (h.keywordId === keywordId) await remove(keywordHistoryStore, h.id);
      }
      for (const row of rows) {
        const item: KeywordRankHistory = {
          id: uuidv4(),
          keywordId,
          rank: row.rank ?? null,
          notes: row.notes ?? null,
          recordedAt: row.recordedAt,
        };
        await keywordHistoryStore.setItem(item.id, item);
      }
    },
  },
  seoIssues: {
    getByAnalysisId: async (analysisId: string) => {
       const all = await getAll<SeoIssue>(seoIssuesStore);
       return all.filter(i => i.analysisId === analysisId);
    },
    create: async (data: Omit<SeoIssue, "id" | "createdAt">) => {
       const now = new Date().toISOString();
       const newItem = { ...data, id: uuidv4(), createdAt: now } as SeoIssue;
       await seoIssuesStore.setItem(newItem.id, newItem);
       return newItem;
    },
    deleteByAnalysisId: async (analysisId: string) => {
       const all = await getAll<SeoIssue>(seoIssuesStore);
       for (const i of all) {
         if (i.analysisId === analysisId) await remove(seoIssuesStore, i.id);
       }
    }
  },
  recommendations: {
    getByAnalysisId: async (analysisId: string) => {
       const all = await getAll<Recommendation>(recommendationsStore);
       return all.filter(r => r.analysisId === analysisId);
    },
    create: async (data: Omit<Recommendation, "id" | "createdAt">) => {
       const now = new Date().toISOString();
       const newItem = { ...data, id: uuidv4(), createdAt: now } as Recommendation;
       await recommendationsStore.setItem(newItem.id, newItem);
       return newItem;
    },
    update: (id: string, data: Partial<Recommendation>) =>
      update<Recommendation>(recommendationsStore, id, data),
    deleteByAnalysisId: async (analysisId: string) => {
       const all = await getAll<Recommendation>(recommendationsStore);
       for (const r of all) {
         if (r.analysisId === analysisId) await remove(recommendationsStore, r.id);
       }
    }
  }
};

// ---------------------------------------------------------
// Storage Hydration Helper (For state management)
// ---------------------------------------------------------

export async function clearAllLocalData() {
  await localforage.clear();
}
