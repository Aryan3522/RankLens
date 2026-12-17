import type { SeoAnalysisResult } from "./seo-analyzer.js";
import {
  getPersistentCachedAnalysis,
  setPersistentCachedAnalysis,
} from "../db/index.js";

export type CacheStatus = "HIT" | "COALESCED" | "MISS" | "BYPASS";

interface CacheEntry {
  result: SeoAnalysisResult;
  storedAtMs: number;
  expiresAtMs: number;
}

const DEFAULT_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_CACHE_ENTRIES = 100;

export function buildAnalysisCacheKey(rawUrl: string, type: string): string {
  const normalizedType = (type || "website").trim().toLowerCase();
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const port = parsed.port ? `:${parsed.port}` : "";
    const pathname =
      parsed.pathname === "/" ? "/" : parsed.pathname.replace(/\/+$/, "");
    const sortedParams = new URLSearchParams(
      Array.from(parsed.searchParams.entries()).sort(([a], [b]) =>
        a.localeCompare(b),
      ),
    ).toString();
    const query = sortedParams ? `?${sortedParams}` : "";
    return `${normalizedType}:${protocol}//${host}${port}${pathname}${query}`;
  } catch {
    return `${normalizedType}:${trimmed.toLowerCase()}`;
  }
}

class AnalysisResultCache {
  private entries = new Map<string, CacheEntry>();
  private inflight = new Map<string, Promise<SeoAnalysisResult>>();
  private hits = 0;
  private misses = 0;
  private coalescedCount = 0;

  constructor(
    private ttlMs = DEFAULT_TTL_MS,
    private maxEntries = MAX_CACHE_ENTRIES,
  ) {}

  get(key: string): { result: SeoAnalysisResult; cachedAt: string; ageSeconds: number } | null {
    const entry = this.entries.get(key);
    const now = Date.now();
    if (entry) {
      if (entry.expiresAtMs <= now) {
        this.entries.delete(key);
      } else {
        // Refresh insertion order for lightweight LRU behavior
        this.entries.delete(key);
        this.entries.set(key, entry);
        this.hits++;
        return {
          result: entry.result,
          cachedAt: new Date(entry.storedAtMs).toISOString(),
          ageSeconds: Math.max(0, Math.floor((now - entry.storedAtMs) / 1000)),
        };
      }
    }

    // L2 persistent cache fallback (shared across restarts / workers on host)
    try {
      const persisted = getPersistentCachedAnalysis(key);
      if (persisted) {
        const storedAtMs = Date.parse(persisted.storedAt) || now;
        this.entries.set(key, {
          result: persisted.result,
          storedAtMs,
          expiresAtMs: persisted.expiresAtMs,
        });
        this.hits++;
        return {
          result: persisted.result,
          cachedAt: persisted.storedAt,
          ageSeconds: Math.max(0, Math.floor((now - storedAtMs) / 1000)),
        };
      }
    } catch {
      // Fall back to L1 memory-only if DB unavailable
    }

    return null;
  }

  set(key: string, result: SeoAnalysisResult): void {
    if (result.unsupported || result.seoScore <= 0) return;

    const now = Date.now();
    if (this.entries.has(key)) {
      this.entries.delete(key);
    } else if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) this.entries.delete(oldestKey);
    }

    this.entries.set(key, {
      result,
      storedAtMs: now,
      expiresAtMs: now + this.ttlMs,
    });

    try {
      setPersistentCachedAnalysis(key, result, this.ttlMs);
    } catch {
      // Ignore persistent write errors
    }
  }

  async resolve(
    key: string,
    runner: () => Promise<SeoAnalysisResult>,
    options?: { bypassCache?: boolean },
  ): Promise<{
    result: SeoAnalysisResult;
    cacheStatus: CacheStatus;
    cachedAt: string | null;
    ageSeconds: number;
  }> {
    const bypass = Boolean(options?.bypassCache);

    if (!bypass) {
      const cached = this.get(key);
      if (cached) {
        return {
          result: cached.result,
          cacheStatus: "HIT",
          cachedAt: cached.cachedAt,
          ageSeconds: cached.ageSeconds,
        };
      }

      const existingInflight = this.inflight.get(key);
      if (existingInflight) {
        this.coalescedCount++;
        const result = await existingInflight;
        return {
          result,
          cacheStatus: "COALESCED",
          cachedAt: new Date().toISOString(),
          ageSeconds: 0,
        };
      }
    }

    this.misses++;
    const runPromise = runner()
      .then((res) => {
        this.set(key, res);
        return res;
      })
      .finally(() => {
        if (this.inflight.get(key) === runPromise) {
          this.inflight.delete(key);
        }
      });

    if (!bypass) {
      this.inflight.set(key, runPromise);
    }

    const result = await runPromise;
    return {
      result,
      cacheStatus: bypass ? "BYPASS" : "MISS",
      cachedAt: null,
      ageSeconds: 0,
    };
  }

  getStats() {
    const now = Date.now();
    for (const [key, entry] of this.entries.entries()) {
      if (entry.expiresAtMs <= now) this.entries.delete(key);
    }
    return {
      entries: this.entries.size,
      maxEntries: this.maxEntries,
      inflight: this.inflight.size,
      hits: this.hits,
      misses: this.misses,
      coalesced: this.coalescedCount,
      ttlSeconds: Math.round(this.ttlMs / 1000),
    };
  }
}

export const analysisCache = new AnalysisResultCache();
