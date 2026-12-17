import * as cheerio from "cheerio";
import puppeteer from "puppeteer";

import { logger } from "./logger.js";

import { validatePublicUrl, UnsafeUrlError } from "./url-guard.js";
import { chromePool } from "./browser-pool.js";

import {
  runLighthouseAudit,
  type LighthouseAuditResult,
} from "./lighthouse-service.js";

import {
  analyzeAiVisibility,
  type AiVisibilityResult,
  type AiCategory,
  type AiEngineReadiness,
  type CrawlProbeResult,
} from "./ai-visibility-analyzer.js";

import {
  enhanceWithLlm,
  isLlmEnabled,
  type LlmEnhancement,
  type AnalysisDigest,
} from "./llm-insights.js";

interface IssueDetail {
  category: string;

  severity:
    | "critical"
    | "warning"
    | "info";

  title: string;

  description: string;

  whyItMatters: string | null;

  affectedUrl: string | null;

  element: string | null;

  lineNumber: number | null;

  fixExample: string | null;

  helpUrl: string | null;
}

interface ActionItem {
  priority: "critical" | "important" | "nice-to-have";
  title: string;
  steps: string[];
  estimatedImpact: number;
  category: string;
}

interface AnalysisSummary {
  headline: string;
  criticalCount: number;
  topActions: string[];
}

interface RecommendationDetail {
  priority:
    | "high"
    | "medium"
    | "low";

  category: string;

  title: string;

  description: string;

  estimatedImpact: number;

  dismissed: boolean;
}

export interface SampledPageSummary {
  url: string;
  status: number;
  title: string | null;
  h1Count: number;
  wordCount: number;
}

export interface AiAssets {
  llmsTxt: string;
  organizationJsonLd: string;
  faqJsonLd: string;
  headMetaSnippet: string;
  detectedSchemaTypes: string[];
  sameAsLinks: string[];
}

export interface SeoAnalysisResult {
  seoScore: number;

  performanceScore: number | null;

  accessibilityScore: number | null;

  bestPracticesScore: number | null;

  metaTitle: string | null;

  metaDescription: string | null;

  h1Count: number;

  h2Count: number;

  wordCount: number;

  internalLinks: number;

  externalLinks: number;

  imagesMissingAlt: number;

  pageLoadScore: number | null;

  mobileScore: number | null;

  pageCount: number;

  lcp: string;

  cls: string;

  fcp: string;

  tti: string;

  speedIndex: string;

  issues: IssueDetail[];

  recommendations: RecommendationDetail[];

  aiVisibilityScore?: number;

  aiVisibilityInsights?: {
    strengths: string[];
    weaknesses: string[];
    recommendations: string[];
  };

  aiVisibilityCategories?: AiCategory[];

  aiEngineReadiness?: AiEngineReadiness[];

  summary?: AnalysisSummary;

  actionPlan?: ActionItem[];

  llmSummary?: LlmEnhancement | null;

  crawlHealth?: CrawlProbeResult;

  sampledPages?: SampledPageSummary[];

  aiAssets?: AiAssets;

  /** True for content types not yet analyzable (YouTube / Instagram). */
  unsupported?: boolean;

  type?: string;

  message?: string;
}

async function fetchPage(
  url: string,
  timeout = 15000,
): Promise<{
  html: string;
  finalUrl: string;
  status: number;
} | null> {
  // Manually follow redirects so every hop is re-validated
  // against the SSRF guard — `redirect: "follow"` would let a
  // public URL bounce us to an internal address.
  const MAX_REDIRECTS = 5;
  const deadline = Date.now() + timeout;
  let currentUrl = url;

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await validatePublicUrl(currentUrl);

      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("Fetch timed out");

      const response = await fetch(currentUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
        redirect: "manual",
        signal: AbortSignal.timeout(remaining),
      });

      // 3xx with a Location header → validate the next hop and continue.
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) {
          // Redirect with no target — malformed; treat as a fetch failure
          // rather than analyzing an empty/redirect body as a real page.
          throw new Error(`Redirect (${response.status}) with no Location header`);
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      const html = await response.text();
      return { html, finalUrl: currentUrl, status: response.status };
    }

    throw new Error("Too many redirects");
  } catch (error) {
    logger.warn(
      {
        url: currentUrl,
        error: String(error),
        ssrf: error instanceof UnsafeUrlError,
      },
      "Failed to fetch page",
    );

    return null;
  }
}

// Rough visible-word count from an HTML string, used to detect
// client-rendered (SPA) shells whose raw HTML has almost no content.
function visibleWordCount(html: string): number {
  const text = cheerio.load(html)("body").text().replace(/\s+/g, " ").trim();
  return text.split(" ").filter((w) => w.length > 1).length;
}

// ======================================================
// RENDERED-DOM FETCH (for JS-rendered / SPA pages)
//
// A plain fetch() returns the un-executed HTML, so single-page
// apps (React/Vue/etc.) come back as an empty <div id="root">
// shell — giving 0 words / no headings for the content + AI
// visibility analysis. When we detect that, we render the page
// in the pooled headless Chrome (which DOES run JS, same engine
// Lighthouse uses) and analyze the real, rendered DOM instead.
// ======================================================

export async function fetchRenderedHtml(url: string, timeout = 12_000): Promise<string | null> {
  let instance: Awaited<ReturnType<typeof chromePool.acquire>> | null = null;
  let browser: Awaited<ReturnType<typeof puppeteer.connect>> | null = null;
  try {
    // The URL was already SSRF-validated upstream; revalidate cheaply.
    await validatePublicUrl(url);

    instance = await chromePool.acquire(8_000);
    browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${instance.port}` });

    const page = await browser.newPage();
    try {
      // Use domcontentloaded instead of networkidle2 so analytics/websockets
      // never stall the fetch, then wait briefly for SPA hydration text.
      await page.goto(url, { waitUntil: "domcontentloaded", timeout }).catch(() => {});
      await page
        .waitForFunction(
          () => Boolean(document.body && document.body.innerText.trim().length > 40),
          { timeout: 3500 },
        )
        .catch(() => {});
      await new Promise((r) => setTimeout(r, 400));
      const content = await page.content();
      return content && content.length > 100 ? content : null;
    } finally {
      await page.close().catch(() => {});
    }
  } catch (error) {
    logger.warn({ url, error: String(error) }, "Rendered-DOM fetch failed");
    return null;
  } finally {
    // Disconnect (do NOT close — that would kill the pooled browser).
    if (browser) await browser.disconnect().catch(() => {});
    if (instance) chromePool.release(instance);
  }
}

export type AnalysisStageCallback = (
  stage: "fetch" | "lighthouse" | "ai" | "assets",
  progress: number,
  message: string,
) => void;

export async function generateSeoAnalysis(
  url: string,
  type: string,
  onProgress?: AnalysisStageCallback,
): Promise<SeoAnalysisResult> {
  logger.info(
    { url, type },
    "Starting SEO analysis",
  );

  if (type === "website") {
    return analyzeWebsite(url, onProgress);
  }

  if (type === "youtube") {
    return analyzeYouTube(url, onProgress);
  }

  return analyzeInstagram(url, onProgress);
}

async function analyzeWebsite(
  rootUrl: string,
  onProgress?: AnalysisStageCallback,
): Promise<SeoAnalysisResult> {
  return analyzePage(rootUrl, onProgress);
}

const AI_BOT_AGENTS = [
  "GPTBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Anthropic-ai",
  "Google-Extended",
  "PerplexityBot",
];

async function safeTextFetch(targetUrl: string, timeoutMs = 4000): Promise<{ status: number; text: string } | null> {
  try {
    await validatePublicUrl(targetUrl);
    const res = await fetch(targetUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; RankLensBot/1.0)",
        Accept: "text/plain, application/xml, text/xml, text/html;q=0.8",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    return { status: res.status, text };
  } catch {
    return null;
  }
}

async function probeCrawlInfra(targetUrl: string): Promise<CrawlProbeResult> {
  const origin = new URL(targetUrl).origin;
  const robotsRes = await safeTextFetch(`${origin}/robots.txt`, 4000);

  let robotsTxtFound = false;
  let robotsBlocksAll = false;
  const blockedAiBots: string[] = [];
  let declaredSitemap: string | null = null;

  if (robotsRes && robotsRes.status >= 200 && robotsRes.status < 300) {
    robotsTxtFound = true;
    const lines = robotsRes.text.split(/\r?\n/);
    let currentAgents: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.split("#")[0]?.trim() || "";
      if (!line) continue;
      const idx = line.indexOf(":");
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim().toLowerCase();
      const val = line.slice(idx + 1).trim();

      if (key === "user-agent") {
        currentAgents.push(val.toLowerCase());
      } else if (key === "disallow") {
        if (val === "/") {
          if (currentAgents.includes("*")) robotsBlocksAll = true;
          for (const bot of AI_BOT_AGENTS) {
            if (currentAgents.includes(bot.toLowerCase()) && !blockedAiBots.includes(bot)) {
              blockedAiBots.push(bot);
            }
          }
        }
        // Reset agent group when next User-agent block starts
      } else if (key === "sitemap" && !declaredSitemap && val.startsWith("http")) {
        declaredSitemap = val;
      }

      if (key !== "user-agent" && key !== "disallow" && key !== "allow") {
        currentAgents = [];
      }
    }
  }

  const sitemapTarget = declaredSitemap || `${origin}/sitemap.xml`;
  const sitemapRes = await safeTextFetch(sitemapTarget, 4000);
  const sitemapFound = Boolean(
    sitemapRes &&
      sitemapRes.status >= 200 &&
      sitemapRes.status < 300 &&
      (sitemapRes.text.includes("<urlset") || sitemapRes.text.includes("<sitemapindex")),
  );
  const sitemapUrlCount = sitemapFound && sitemapRes
    ? (sitemapRes.text.match(/<loc>/gi) || []).length
    : 0;

  return {
    robotsTxtFound,
    robotsBlocksAll,
    blockedAiBots,
    sitemapFound,
    sitemapUrlCount,
    sitemapUrl: sitemapFound ? sitemapTarget : null,
  };
}

async function sampleInternalPages(
  $: cheerio.CheerioAPI,
  finalUrl: string,
  primaryTitle: string,
  primaryDesc: string,
): Promise<{
  sampledPages: SampledPageSummary[];
  siteIssues: IssueDetail[];
  siteRecs: RecommendationDetail[];
}> {
  const origin = new URL(finalUrl).origin;
  const candidates: string[] = [];
  const seen = new Set<string>([finalUrl.replace(/\/+$/, "")]);

  $("nav a[href], header a[href], main a[href], a[href]").each((_, el) => {
    if (candidates.length >= 3) return;
    const raw = $(el).attr("href")?.trim();
    if (!raw || raw.startsWith("#") || raw.startsWith("mailto:") || raw.startsWith("tel:") || raw.startsWith("javascript:")) {
      return;
    }
    try {
      const resolved = new URL(raw, finalUrl);
      if (resolved.origin !== origin) return;
      if (/\.(pdf|png|jpg|jpeg|webp|svg|css|js|xml|zip)$/i.test(resolved.pathname)) return;
      if (/\/(login|signup|signin|logout|auth)\b/i.test(resolved.pathname)) return;
      resolved.hash = "";
      const norm = resolved.toString().replace(/\/+$/, "");
      if (!seen.has(norm)) {
        seen.add(norm);
        candidates.push(resolved.toString());
      }
    } catch {
      /* ignore malformed href */
    }
  });

  if (candidates.length === 0) {
    return { sampledPages: [], siteIssues: [], siteRecs: [] };
  }

  const settled = await Promise.allSettled(
    candidates.map(async (pageUrl) => {
      const fetched = await fetchPage(pageUrl, 4500);
      if (!fetched) {
        return { url: pageUrl, status: 0, title: null, desc: null, h1Count: 0, wordCount: 0 };
      }
      const $$ = cheerio.load(fetched.html);
      const t = $$("title").first().text().trim() || null;
      const d = $$('meta[name="description"]').attr("content")?.trim() || null;
      const h1 = $$("h1").length;
      const wc = $$("body").text().replace(/\s+/g, " ").trim().split(" ").filter((w) => w.length > 1).length;
      return { url: fetched.finalUrl, status: fetched.status, title: t, desc: d, h1Count: h1, wordCount: wc };
    }),
  );

  const sampledPages: SampledPageSummary[] = [];
  const siteIssues: IssueDetail[] = [];
  const siteRecs: RecommendationDetail[] = [];
  const seenTitles = new Map<string, string>();
  if (primaryTitle) seenTitles.set(primaryTitle.toLowerCase(), finalUrl);
  const seenDescs = new Map<string, string>();
  if (primaryDesc) seenDescs.set(primaryDesc.toLowerCase(), finalUrl);

  for (const res of settled) {
    if (res.status !== "fulfilled") continue;
    const p = res.value;
    sampledPages.push({
      url: p.url,
      status: p.status,
      title: p.title,
      h1Count: p.h1Count,
      wordCount: p.wordCount,
    });

    if (p.status === 0 || p.status >= 400) {
      siteIssues.push({
        category: "Crawlability",
        severity: "critical",
        title: `Broken internal link detected (${p.status || "unreachable"})`,
        description: `Linked page ${p.url} returned HTTP ${p.status || "error"} during multi-page sampling.`,
        whyItMatters: "Broken internal links waste crawl budget and stop search & AI crawlers from discovering deeper pages.",
        affectedUrl: p.url,
        element: `<a href="${p.url}">`,
        lineNumber: null,
        fixExample: `Update or remove the broken link pointing to ${p.url}, or restore the route with HTTP 200.`,
        helpUrl: null,
      });
      siteRecs.push({
        priority: "high",
        category: "Crawlability",
        title: `Fix broken internal link (${new URL(p.url).pathname})`,
        description: `Ensure ${p.url} returns HTTP 200 or update the internal link pointing to it.`,
        estimatedImpact: 75,
        dismissed: false,
      });
    } else {
      if (p.title) {
        const key = p.title.toLowerCase();
        const prevUrl = seenTitles.get(key);
        if (prevUrl) {
          siteIssues.push({
            category: "Meta Tags",
            severity: "warning",
            title: "Duplicate <title> across multiple pages",
            description: `${p.url} shares the exact same title ("${p.title}") as ${prevUrl}.`,
            whyItMatters: "Unique titles help Google and AI engines distinguish each page's distinct topic and avoid keyword cannibalization.",
            affectedUrl: p.url,
            element: `<title>${p.title}</title>`,
            lineNumber: null,
            fixExample: `<title>${new URL(p.url).pathname.replace(/\W+/g, " ").trim() || "Page"} — ${p.title}</title>`,
            helpUrl: null,
          });
        } else {
          seenTitles.set(key, p.url);
        }
      }
      if (p.desc) {
        const dKey = p.desc.toLowerCase();
        if (seenDescs.has(dKey)) {
          siteIssues.push({
            category: "Meta Tags",
            severity: "info",
            title: "Duplicate meta description on internal page",
            description: `${p.url} reuses the same meta description as ${seenDescs.get(dKey)}.`,
            whyItMatters: "Unique descriptions let each route earn tailored snippets for distinct queries.",
            affectedUrl: p.url,
            element: null,
            lineNumber: null,
            fixExample: null,
            helpUrl: null,
          });
        } else {
          seenDescs.set(dKey, p.url);
        }
      }
    }
  }

  return { sampledPages, siteIssues, siteRecs };
}

async function analyzePage(
  url: string,
  onProgress?: AnalysisStageCallback,
): Promise<SeoAnalysisResult> {
  // ======================================================
  // RUN FETCH + LIGHTHOUSE + CRAWL PROBE IN PARALLEL
  // ======================================================

  onProgress?.("fetch", 15, "Fetching page DOM, robots.txt & sitemap.xml");

  const [fetchResult, lighthouseSettled, crawlProbeSettled] = await Promise.allSettled([
    fetchPage(url),
    runLighthouseAudit(url),
    probeCrawlInfra(url),
  ]);

  onProgress?.("lighthouse", 45, "Checking Core Web Vitals & internal routes");

  const fetched = fetchResult.status === "fulfilled" ? fetchResult.value : null;
  const crawlHealth: CrawlProbeResult | undefined =
    crawlProbeSettled.status === "fulfilled" ? crawlProbeSettled.value : undefined;

  let lighthouseResult: LighthouseAuditResult = {
    seoScore: 0,
    performanceScore: 0,
    accessibilityScore: 0,
    bestPracticesScore: 0,
    lcp: "N/A",
    cls: "N/A",
    fcp: "N/A",
    tti: "N/A",
    speedIndex: "N/A",
    metrics: {
      lcpMs: null,
      fcpMs: null,
      clsValue: null,
      ttiMs: null,
      speedIndexMs: null,
      tbtMs: null,
    },
    failedAudits: [],
    auditDurationMs: 0,
  };

  if (lighthouseSettled.status === "fulfilled") {
    lighthouseResult = lighthouseSettled.value;
  } else {
    logger.warn(
      {
        url,
        error: lighthouseSettled.reason,
      },
      "Lighthouse failed — using fallback scores",
    );
  }

  // ======================================================
  // FETCH FAILED → FALL BACK TO HEADLESS CHROME RENDER
  // ======================================================

  let finalUrl = fetched?.finalUrl ?? url;
  let html = fetched && fetched.status < 400 ? fetched.html : "";

  if (!html || visibleWordCount(html) < 50) {
    const rendered = await fetchRenderedHtml(finalUrl);
    if (rendered && (!html || visibleWordCount(rendered) >= visibleWordCount(html))) {
      html = rendered;
      logger.info({ url: finalUrl }, "Using JS-rendered DOM from pooled Chrome");
    }
  }

  if (!html) {
    return {
      seoScore: 0,

      performanceScore: 0,

      accessibilityScore: 0,

      bestPracticesScore: 0,

      metaTitle: null,

      metaDescription: null,

      h1Count: 0,

      h2Count: 0,

      wordCount: 0,

      internalLinks: 0,

      externalLinks: 0,

      imagesMissingAlt: 0,

      pageLoadScore: 0,

      mobileScore: 0,

      pageCount: 1,

      crawlHealth,

      sampledPages: [],

      lcp: "N/A",

      cls: "N/A",

      fcp: "N/A",

      tti: "N/A",

      speedIndex: "N/A",

      issues: [
        {
          category:
            "Crawlability",

          severity:
            "critical",

          title:
            "Page could not be fetched",

          description:
            `Unable to reach ${url} (HTTP ${fetched?.status ?? "network error"}).`,

          whyItMatters:
            "If the page can't be reached, neither search engines nor AI crawlers can index or cite it.",

          affectedUrl: url,

          element: null,

          lineNumber: null,

          fixExample:
            "Verify the URL is publicly reachable without login walls, firewall blocks, or DNS errors.",

          helpUrl: null,
        },
      ],

      recommendations: [
        {
          priority: "high",

          category:
            "Crawlability",

          title:
            "Make the page publicly crawlable",

          description:
            `Ensure ${url} returns HTTP 200 for public requests and isn't blocking headless browsers.`,

          estimatedImpact:
            100,

          dismissed: false,
        },
      ],

      aiVisibilityScore: 0,

      aiVisibilityInsights: {
        strengths: [],
        weaknesses: ["Page could not be fetched for AI visibility analysis"],
        recommendations: ["Ensure the page is publicly accessible for AI crawlers"],
      },

      summary: {
        headline: `Unable to fetch ${url}. Verify that the site is online and publicly accessible.`,
        criticalCount: 1,
        topActions: ["Make the page publicly crawlable"],
      },
    };
  }

  const $ = cheerio.load(html);

  const issues: IssueDetail[] =
    [];

  const recommendations: RecommendationDetail[] =
    [];

  // ======================================================
  // LIGHTHOUSE AUDITS
  // ======================================================

  const HANDLED_BY_PERSONALIZED_RULES = new Set([
    "meta-description",
    "document-title",
    "html-has-lang",
    "canonical",
    "viewport",
    "image-alt",
    "is-crawlable",
  ]);

  lighthouseResult.failedAudits
    .filter((audit) => !HANDLED_BY_PERSONALIZED_RULES.has(audit.id))
    .forEach((audit) => {
      issues.push({
        category: "Performance",
        severity: audit.score === 0 ? "critical" : "warning",
        title: audit.title,
        description: audit.description,
        whyItMatters:
          "Slow or unstable pages are crawled less often and ranked lower by both search and AI systems.",
        affectedUrl: finalUrl,
        element: audit.displayValue || null,
        lineNumber: null,
        fixExample: null,
        helpUrl: null,
      });

      recommendations.push({
        priority: audit.score === 0 ? "high" : "medium",
        category: "Performance",
        title: `Improve: ${audit.title}`,
        description: audit.description.replace(/\[.*?\]\((.*?)\)/g, "$1").slice(0, 260),
        estimatedImpact: Math.round((1 - (audit.score || 0)) * 50),
        dismissed: false,
      });
    });

  // ======================================================
  // BASIC SEO RULES
  // ======================================================

  const title =
    $("title")
      .first()
      .text()
      .trim();

  const metaDescription =
    $(
      'meta[name="description"]',
    ).attr("content") || "";

  const h1Count =
    $("h1").length;

  const h2Count =
    $("h2").length;

  const imagesMissingAlt =
    $(
      "img:not([alt])",
    ).length;

  const bodyText = $("body")
    .text()
    .replace(/\s+/g, " ")
    .trim();

  const wordCount =
    bodyText
      .split(" ")
      .filter(
        (word) =>
          word.length > 1,
      ).length;

  // ======================================================
  // LINKS
  // ======================================================

  let internalLinks = 0;

  let externalLinks = 0;

  $("a[href]").each(
    (_, element) => {
      const href = $(element)
        .attr("href")
        ?.trim();

      if (
        !href ||
        href.startsWith("#") ||
        href.startsWith(
          "javascript:",
        )
      ) {
        return;
      }

      if (
        href.startsWith("http")
      ) {
        externalLinks++;
      } else {
        internalLinks++;
      }
    },
  );

  // ======================================================
  // PERSONALIZED ON-PAGE & TECHNICAL SEO AUDIT
  // ======================================================

  const parsedUrl = new URL(finalUrl);
  const hostName = parsedUrl.hostname.replace(/^www\./, "");
  const h1Texts = $("h1")
    .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
    .get()
    .filter(Boolean);
  const canonicalHref = $('link[rel="canonical"]').attr("href")?.trim() || "";
  const robotsContent = (
    $('meta[name="robots"]').attr("content") ||
    $('meta[name="googlebot"]').attr("content") ||
    ""
  ).toLowerCase();
  const viewportContent = $('meta[name="viewport"]').attr("content")?.trim() || "";
  const htmlLang = $("html").attr("lang")?.trim() || "";
  const ogTitle = $('meta[property="og:title"]').attr("content")?.trim() || "";
  const ogDesc = $('meta[property="og:description"]').attr("content")?.trim() || "";
  const ogImage = $('meta[property="og:image"]').attr("content")?.trim() || "";
  const jsonLdCount = $('script[type="application/ld+json"]').length;
  const totalImages = $("img").length;
  const missingAltSrcs = $("img:not([alt]), img[alt='']")
    .map((_, el) => $(el).attr("src")?.trim())
    .get()
    .filter(Boolean)
    .slice(0, 3);
  const realMissingAlt = $("img:not([alt]), img[alt='']").length;
  const effectiveMissingAlt = Math.max(imagesMissingAlt, realMissingAlt);
  const firstParagraph = $("p")
    .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
    .get()
    .find((p) => p.length > 40) || "";

  // 1. Title tag checks
  if (!title) {
    const suggestedTitle = h1Texts[0]
      ? `${h1Texts[0].slice(0, 45)} — ${hostName}`
      : `${hostName} — Official Site & Solutions`;
    issues.push({
      category: "Meta Tags",
      severity: "critical",
      title: "Missing <title> tag",
      description: `No <title> element was found on ${finalUrl}.`,
      whyItMatters:
        "The title tag is the strongest on-page topic signal for Google and the first label AI assistants read.",
      affectedUrl: finalUrl,
      element: null,
      lineNumber: null,
      fixExample: `<title>${suggestedTitle}</title>`,
      helpUrl: "https://developers.google.com/search/docs/appearance/title-link",
    });
    recommendations.push({
      priority: "high",
      category: "Meta Tags",
      title: `Add a descriptive <title> tag (${suggestedTitle})`,
      description: `Add a 50–60 character <title> summarizing ${hostName}'s primary value proposition and target keyword.`,
      estimatedImpact: 85,
      dismissed: false,
    });
  } else if (title.length < 30 || title.length > 60) {
    const tooShort = title.length < 30;
    issues.push({
      category: "Meta Tags",
      severity: "warning",
      title: tooShort
        ? `Title tag is too short (${title.length} chars)`
        : `Title tag exceeds 60 characters (${title.length} chars)`,
      description: tooShort
        ? `Your current title ("${title}") is ${title.length} characters. Aim for 50–60 characters to include primary keywords and brand context.`
        : `Your current title ("${title.slice(0, 65)}…") is ${title.length} characters and may be truncated in Google search results.`,
      whyItMatters:
        "Titles between 30 and 60 characters display cleanly in SERPs without truncation and improve click-through rate.",
      affectedUrl: finalUrl,
      element: `<title>${title}</title>`,
      lineNumber: null,
      fixExample: tooShort
        ? `<title>${title} — Key Benefit & Brand | ${hostName}</title>`
        : `<title>${title.slice(0, 57).trim()}...</title>`,
      helpUrl: "https://developers.google.com/search/docs/appearance/title-link",
    });
    recommendations.push({
      priority: "medium",
      category: "Meta Tags",
      title: tooShort
        ? `Expand your title tag from ${title.length} to 50–60 characters`
        : `Tighten your title tag from ${title.length} to under 60 characters`,
      description: `Refine "${title.slice(0, 48)}${title.length > 48 ? "…" : ""}" so the primary keyword sits near the front without clipping.`,
      estimatedImpact: 55,
      dismissed: false,
    });
  }

  // 2. Meta description checks
  if (!metaDescription) {
    const draftDesc = (firstParagraph || `${h1Texts[0] || hostName} — explore features, benchmarks, and pricing on ${hostName}.`)
      .slice(0, 155)
      .trim();
    issues.push({
      category: "Meta Tags",
      severity: "warning",
      title: "Missing meta description",
      description: `No <meta name="description"> tag was found on ${finalUrl}.`,
      whyItMatters:
        "Search engines and AI answer previews use the meta description as your snippet; missing it lets crawlers pull random navigation or footer copy.",
      affectedUrl: finalUrl,
      element: null,
      lineNumber: null,
      fixExample: `<meta name="description" content="${draftDesc}" />`,
      helpUrl: "https://developers.google.com/search/docs/appearance/snippet",
    });
    recommendations.push({
      priority: "high",
      category: "Meta Tags",
      title: "Write a 140–160 character meta description",
      description: `Add a compelling summary for ${hostName} explaining what visitors get and why they should click.`,
      estimatedImpact: 70,
      dismissed: false,
    });
  } else if (metaDescription.length < 120 || metaDescription.length > 160) {
    const tooShort = metaDescription.length < 120;
    issues.push({
      category: "Meta Tags",
      severity: "info",
      title: tooShort
        ? `Meta description is brief (${metaDescription.length} chars)`
        : `Meta description may truncate (${metaDescription.length} chars)`,
      description: `Current description (${metaDescription.length} chars): "${metaDescription.slice(0, 140)}${metaDescription.length > 140 ? "…" : ""}". Target 120–160 characters for maximum SERP clarity.`,
      whyItMatters:
        "Well-sized descriptions earn higher organic CTR and give AI crawlers a concise summary.",
      affectedUrl: finalUrl,
      element: `<meta name="description" content="${metaDescription}" />`,
      lineNumber: null,
      fixExample: null,
      helpUrl: "https://developers.google.com/search/docs/appearance/snippet",
    });
  }

  // 3. Heading hierarchy (H1 / H2)
  if (h1Count === 0) {
    issues.push({
      category: "Content Structure",
      severity: "critical",
      title: "Missing primary <h1> heading",
      description: `No <h1> tag was detected on ${finalUrl}.`,
      whyItMatters:
        "Search engines and LLMs look for a single clear <h1> to identify the page's primary subject.",
      affectedUrl: finalUrl,
      element: null,
      lineNumber: null,
      fixExample: `<h1>${title || `${hostName} — Main Topic Headline`}</h1>`,
      helpUrl: null,
    });
    recommendations.push({
      priority: "high",
      category: "Content Structure",
      title: "Add a clear, keyword-rich <h1> headline above the fold",
      description: `Include one <h1> matching user search intent on ${finalUrl} instead of styling a <div> or <span> as the hero title.`,
      estimatedImpact: 75,
      dismissed: false,
    });
  } else if (h1Count > 1) {
    issues.push({
      category: "Content Structure",
      severity: "warning",
      title: `Multiple <h1> tags detected (${h1Count} found)`,
      description: `Found ${h1Count} <h1> elements (${h1Texts.slice(0, 3).map((t) => `"${t}"`).join(", ")}). Use one primary <h1> and demote secondary section headers to <h2>.`,
      whyItMatters:
        "A single <h1> establishes unambiguous document hierarchy for crawlers and screen readers.",
      affectedUrl: finalUrl,
      element: h1Texts.slice(0, 3).map((t) => `<h1>${t}</h1>`).join("\n"),
      lineNumber: null,
      fixExample: h1Texts[0] ? `<h1>${h1Texts[0]}</h1>\n<!-- Use <h2> for subsections -->` : null,
      helpUrl: null,
    });
  }

  if (h2Count === 0 && wordCount > 200) {
    issues.push({
      category: "Content Structure",
      severity: "warning",
      title: "No <h2> subheadings found",
      description: `The page has ${wordCount} words with 0 <h2> section headings, making it harder for Google and AI models to chunk topics.`,
      whyItMatters:
        "Descriptive <h2> headings let search engines extract jump-links and let AI engines isolate exact answers.",
      affectedUrl: finalUrl,
      element: null,
      lineNumber: null,
      fixExample: "<h2>How it works</h2>\n<h2>Key benefits & pricing</h2>",
      helpUrl: null,
    });
  }

  // 4. Images missing alt text
  if (effectiveMissingAlt > 0) {
    issues.push({
      category: "Accessibility",
      severity: effectiveMissingAlt >= 5 ? "critical" : "warning",
      title: `${effectiveMissingAlt} image${effectiveMissingAlt === 1 ? "" : "s"} missing descriptive alt text`,
      description: `Out of ${totalImages} images on ${finalUrl}, ${effectiveMissingAlt} lack meaningful alt attributes${missingAltSrcs.length ? ` (e.g. ${missingAltSrcs.join(", ")})` : ""}.`,
      whyItMatters:
        "Alt text powers Google Image search rankings, accessibility, and multimodal AI comprehension.",
      affectedUrl: finalUrl,
      element: missingAltSrcs[0] ? `<img src="${missingAltSrcs[0]}" />` : null,
      lineNumber: null,
      fixExample: missingAltSrcs[0]
        ? `<img src="${missingAltSrcs[0]}" alt="Descriptive summary of what the image shows" />`
        : '<img src="..." alt="Descriptive summary of the visual" />',
      helpUrl: null,
    });
    recommendations.push({
      priority: "medium",
      category: "Accessibility",
      title: `Add alt text to ${effectiveMissingAlt} image${effectiveMissingAlt === 1 ? "" : "s"}`,
      description: `Write concise, natural descriptions for images on ${finalUrl} (use alt="" only for purely decorative icons).`,
      estimatedImpact: 45,
      dismissed: false,
    });
  }

  // 5. Canonical & robots directives
  if (robotsContent.includes("noindex")) {
    issues.push({
      category: "Crawlability",
      severity: "critical",
      title: "Page is blocked from indexing (noindex)",
      description: `Found meta robots directive "${robotsContent}", which prevents Google and AI search crawlers from indexing ${finalUrl}.`,
      whyItMatters:
        "A noindex directive removes the page from search results entirely regardless of content quality.",
      affectedUrl: finalUrl,
      element: `<meta name="robots" content="${robotsContent}" />`,
      lineNumber: null,
      fixExample: '<meta name="robots" content="index, follow" />',
      helpUrl: "https://developers.google.com/search/docs/crawling-indexing/block-indexing",
    });
  }

  if (!canonicalHref) {
    issues.push({
      category: "Technical SEO",
      severity: "warning",
      title: "Missing canonical link tag",
      description: `No <link rel="canonical"> tag was found on ${finalUrl}.`,
      whyItMatters:
        "Canonical tags consolidate ranking equity across URL variants (http/https, www/non-www, UTM params).",
      affectedUrl: finalUrl,
      element: null,
      lineNumber: null,
      fixExample: `<link rel="canonical" href="${finalUrl}" />`,
      helpUrl: "https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls",
    });
    recommendations.push({
      priority: "medium",
      category: "Technical SEO",
      title: "Set a self-referencing canonical URL",
      description: `Add <link rel="canonical" href="${finalUrl}" /> in <head> to avoid duplicate-URL dilution.`,
      estimatedImpact: 50,
      dismissed: false,
    });
  }

  // 6. Open Graph / Social metadata
  const missingOg = [
    !ogTitle && "og:title",
    !ogDesc && "og:description",
    !ogImage && "og:image",
  ].filter(Boolean) as string[];
  if (missingOg.length > 0) {
    issues.push({
      category: "Meta Tags",
      severity: "info",
      title: `Missing Open Graph tags (${missingOg.join(", ")})`,
      description: `Social and AI link previews are missing ${missingOg.join(", ")} on ${finalUrl}.`,
      whyItMatters:
        "Open Graph metadata controls rich link cards across Slack, LinkedIn, X, and AI answer citations.",
      affectedUrl: finalUrl,
      element: null,
      lineNumber: null,
      fixExample: [
        `<meta property="og:title" content="${title || hostName}" />`,
        `<meta property="og:description" content="${metaDescription || `Explore ${hostName}`}" />`,
        `<meta property="og:url" content="${finalUrl}" />`,
        `<meta property="og:image" content="${parsedUrl.origin}/og-image.png" />`,
      ].join("\n"),
      helpUrl: null,
    });
  }

  // 7. Viewport & HTML lang
  if (!viewportContent) {
    issues.push({
      category: "Technical SEO",
      severity: "critical",
      title: "Missing mobile viewport meta tag",
      description: "No <meta name=\"viewport\"> tag found — mobile search indexing requires responsive viewport configuration.",
      whyItMatters:
        "Google uses mobile-first indexing; pages without a viewport meta tag fail mobile usability checks.",
      affectedUrl: finalUrl,
      element: null,
      lineNumber: null,
      fixExample: '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
      helpUrl: null,
    });
  }

  if (!htmlLang) {
    issues.push({
      category: "Technical SEO",
      severity: "info",
      title: "Missing lang attribute on <html>",
      description: "The root <html> tag has no lang attribute (e.g. lang=\"en\").",
      whyItMatters:
        "Declaring document language improves international targeting, accessibility, and LLM language routing.",
      affectedUrl: finalUrl,
      element: "<html>",
      lineNumber: null,
      fixExample: '<html lang="en">',
      helpUrl: null,
    });
  }

  // 8. Content depth & internal links
  if (wordCount < 300) {
    issues.push({
      category: "Content Structure",
      severity: "warning",
      title: `Thin page copy (${wordCount} words detected)`,
      description: `Only ${wordCount} readable words were extracted from ${finalUrl}. Pages under 300 words rarely carry enough topical depth to rank competitively.`,
      whyItMatters:
        "Both Google's helpful-content systems and AI engines rely on clear, substantive explanations and concrete facts.",
      affectedUrl: finalUrl,
      element: null,
      lineNumber: null,
      fixExample: null,
      helpUrl: null,
    });
    recommendations.push({
      priority: "high",
      category: "Content Structure",
      title: `Expand on-page copy from ${wordCount} to 500+ substantive words`,
      description: `Add clear answers to buyer questions, concrete metrics, and an FAQ section on ${finalUrl}.`,
      estimatedImpact: 72,
      dismissed: false,
    });
  }

  if (internalLinks < 3) {
    recommendations.push({
      priority: "medium",
      category: "Internal Linking",
      title: `Strengthen internal linking (only ${internalLinks} internal link${internalLinks === 1 ? "" : "s"} found)`,
      description: `Add descriptive contextual links from ${finalUrl} to your key product, docs, or pricing pages so crawlers discover site hierarchy.`,
      estimatedImpact: 52,
      dismissed: false,
    });
  }

  // 9. Structured data (JSON-LD)
  if (jsonLdCount === 0) {
    issues.push({
      category: "Structured Data",
      severity: "warning",
      title: "No JSON-LD structured data detected",
      description: `Zero <script type="application/ld+json"> blocks were found on ${finalUrl}.`,
      whyItMatters:
        "Schema.org JSON-LD lets Google render rich results and helps ChatGPT, Claude, and Perplexity verify your brand and entities.",
      affectedUrl: finalUrl,
      element: null,
      lineNumber: null,
      fixExample: JSON.stringify(
        {
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: title || hostName,
          url: finalUrl,
          description: metaDescription || `Official page for ${hostName}`,
        },
        null,
        2,
      ),
      helpUrl: "https://schema.org/",
    });
    recommendations.push({
      priority: "high",
      category: "Structured Data",
      title: "Add Schema.org JSON-LD (WebPage / Organization / FAQPage)",
      description: `Embed a JSON-LD block describing ${hostName}, its core offering, and FAQ answers in <head>.`,
      estimatedImpact: 82,
      dismissed: false,
    });
  }

  // 10. Real /robots.txt & /sitemap.xml findings
  if (crawlHealth) {
    if (crawlHealth.robotsBlocksAll) {
      issues.push({
        category: "Crawlability",
        severity: "critical",
        title: "robots.txt blocks all search and AI crawlers",
        description: `${parsedUrl.origin}/robots.txt contains "User-agent: * / Disallow: /", preventing crawlers from indexing your site.`,
        whyItMatters: "When robots.txt disallows '/', search engines and AI crawlers cannot crawl or cite any pages.",
        affectedUrl: `${parsedUrl.origin}/robots.txt`,
        element: "User-agent: *\nDisallow: /",
        lineNumber: null,
        fixExample: `User-agent: *\nAllow: /\n\nSitemap: ${parsedUrl.origin}/sitemap.xml`,
        helpUrl: "https://developers.google.com/search/docs/crawling-indexing/robots/intro",
      });
    } else if (crawlHealth.blockedAiBots.length > 0) {
      issues.push({
        category: "Crawlability",
        severity: "warning",
        title: `robots.txt blocks AI crawlers (${crawlHealth.blockedAiBots.join(", ")})`,
        description: `Your robots.txt explicitly blocks ${crawlHealth.blockedAiBots.join(", ")}, reducing visibility in AI answer engines.`,
        whyItMatters: "Blocked AI bots cannot read updated pricing, docs, or factual statements from your site.",
        affectedUrl: `${parsedUrl.origin}/robots.txt`,
        element: crawlHealth.blockedAiBots.map((b) => `User-agent: ${b}\nDisallow: /`).join("\n"),
        lineNumber: null,
        fixExample: crawlHealth.blockedAiBots.map((b) => `User-agent: ${b}\nAllow: /`).join("\n"),
        helpUrl: null,
      });
    }

    if (!crawlHealth.sitemapFound) {
      issues.push({
        category: "Crawlability",
        severity: "warning",
        title: "No accessible XML sitemap found",
        description: `Checked ${parsedUrl.origin}/sitemap.xml (and robots.txt Sitemap directives) and did not find a valid XML sitemap.`,
        whyItMatters: "XML sitemaps help Google and AI crawlers discover new pages and freshness timestamps quickly.",
        affectedUrl: `${parsedUrl.origin}/sitemap.xml`,
        element: null,
        lineNumber: null,
        fixExample: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${finalUrl}</loc></url>\n</urlset>`,
        helpUrl: "https://developers.google.com/search/docs/crawling-indexing/sitemaps/overview",
      });
    }
  }

  // 11. Sample up to 3 internal routes for site-wide checks
  const { sampledPages, siteIssues, siteRecs } = await sampleInternalPages(
    $,
    finalUrl,
    title,
    metaDescription,
  );
  issues.push(...siteIssues);
  recommendations.push(...siteRecs);

  // Deterministic fallback SEO score when Lighthouse failed/timed out on target site
  const computedFallbackSeo = (() => {
    let s = 100;
    if (!title) s -= 22;
    else if (title.length < 30 || title.length > 60) s -= 6;
    if (!metaDescription) s -= 14;
    if (h1Count === 0) s -= 16;
    else if (h1Count > 1) s -= 6;
    if (!canonicalHref) s -= 8;
    if (!viewportContent) s -= 12;
    if (robotsContent.includes("noindex")) s -= 30;
    if (effectiveMissingAlt > 0) s -= Math.min(10, effectiveMissingAlt * 2);
    if (wordCount < 300) s -= 10;
    if (jsonLdCount === 0) s -= 8;
    return Math.max(15, Math.min(100, s));
  })();

  const effectiveSeoScore =
    lighthouseResult.seoScore > 0 ? lighthouseResult.seoScore : computedFallbackSeo;
  const effectivePerfScore =
    lighthouseResult.performanceScore > 0 ? lighthouseResult.performanceScore : 72;

  // ======================================================
  // AI VISIBILITY + SYNTHESIS
  // ======================================================

  onProgress?.("ai", 75, "Scoring 12 AI visibility & E-E-A-T signals");

  const ai = analyzeAiVisibility(
    $,
    finalUrl,
    effectivePerfScore,
    effectivePerfScore,
    crawlHealth,
  );

  onProgress?.("assets", 90, "Building action plan & tailored AI Readiness Kit");

  const actionPlan = buildActionPlan(issues, recommendations, ai);
  const summary = buildSummary(
    effectiveSeoScore,
    ai.aiVisibilityScore,
    issues,
    actionPlan,
  );

  // Optional hybrid Claude layer — runs only when ANTHROPIC_API_KEY is set,
  // and never blocks or fails the analysis (returns null on any error/timeout).
  let llmSummary: LlmEnhancement | null = null;
  if (isLlmEnabled()) {
    const digest: AnalysisDigest = {
      url: finalUrl,
      title: title || null,
      metaDescription: metaDescription || null,
      headingOutline: buildHeadingOutline($),
      excerpt: bodyText.slice(0, 1800),
      wordCount,
      seoScore: effectiveSeoScore,
      aiVisibilityScore: ai.aiVisibilityScore,
      categoryScores: ai.aiVisibilityCategories.map((c) => ({
        label: c.label,
        score: c.score,
        status: c.status,
      })),
      topWeaknesses: ai.aiVisibilityInsights.weaknesses.slice(0, 6),
    };
    llmSummary = await enhanceWithLlm(digest);
  }

  const hasLighthouse = lighthouseSettled.status === "fulfilled";
  const aiAssets = buildAiAssets({
    $,
    finalUrl,
    origin: parsedUrl.origin,
    hostName,
    title,
    metaDescription,
    ogImage,
    firstParagraph,
    h1Texts,
    crawlHealth,
    sampledPages,
  });

  return {
    seoScore:
      effectiveSeoScore,

    performanceScore:
      hasLighthouse ? lighthouseResult.performanceScore : null,

    accessibilityScore:
      hasLighthouse ? lighthouseResult.accessibilityScore : null,

    bestPracticesScore:
      hasLighthouse ? lighthouseResult.bestPracticesScore : null,

    metaTitle:
      title || null,

    metaDescription:
      metaDescription ||
      null,

    h1Count,

    h2Count,

    wordCount,

    internalLinks,

    externalLinks,

    imagesMissingAlt: effectiveMissingAlt,

    pageLoadScore:
      hasLighthouse ? lighthouseResult.performanceScore : null,

    mobileScore:
      hasLighthouse ? lighthouseResult.performanceScore : null,

    pageCount: 1 + sampledPages.length,

    crawlHealth,

    sampledPages,

    aiAssets,

    lcp:
      lighthouseResult.lcp,

    cls:
      lighthouseResult.cls,

    fcp:
      lighthouseResult.fcp,

    tti:
      lighthouseResult.tti,

    speedIndex:
      lighthouseResult.speedIndex,

    issues,

    recommendations,

    ...ai,

    summary,

    actionPlan,

    llmSummary,
  };
}

// ======================================================
// SYNTHESIS HELPERS
// ======================================================

function escapeHtmlAttr(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildAiAssets(params: {
  $: cheerio.CheerioAPI;
  finalUrl: string;
  origin: string;
  hostName: string;
  title: string;
  metaDescription: string;
  ogImage: string;
  firstParagraph: string;
  h1Texts: string[];
  crawlHealth?: CrawlProbeResult;
  sampledPages: SampledPageSummary[];
}): AiAssets {
  const {
    $,
    finalUrl,
    origin,
    hostName,
    title,
    metaDescription,
    ogImage,
    firstParagraph,
    h1Texts,
    crawlHealth,
    sampledPages,
  } = params;

  const ogSiteName = $('meta[property="og:site_name"]').attr("content")?.trim() || "";
  const siteName =
    ogSiteName ||
    (title ? title.split(/\s[—\-|·:]\s/)[0]?.trim() : "") ||
    h1Texts[0] ||
    hostName;
  const summaryText = (metaDescription || firstParagraph || `Official page for ${siteName}.`)
    .replace(/\s+/g, " ")
    .trim();

  // Detect existing JSON-LD @type names
  const schemaTypes = new Set<string>();
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const parsed = JSON.parse($(el).text() || "{}");
      const nodes = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.["@graph"])
          ? parsed["@graph"]
          : [parsed];
      for (const n of nodes) {
        const t = n?.["@type"];
        if (typeof t === "string") schemaTypes.add(t);
        else if (Array.isArray(t)) t.forEach((x) => typeof x === "string" && schemaTypes.add(x));
      }
    } catch {
      // Ignore malformed JSON-LD on target site
    }
  });

  // Extract verified social/entity profiles linked on the page
  const SOCIAL_HOSTS = [
    "github.com",
    "x.com",
    "twitter.com",
    "linkedin.com",
    "youtube.com",
    "instagram.com",
    "facebook.com",
  ];
  const sameAsSet = new Set<string>();
  $("a[href^='http']").each((_, el) => {
    if (sameAsSet.size >= 6) return false;
    const href = $(el).attr("href")?.trim();
    if (!href) return;
    try {
      const u = new URL(href);
      const h = u.hostname.replace(/^www\./, "").toLowerCase();
      if (SOCIAL_HOSTS.some((s) => h === s || h.endsWith(`.${s}`))) {
        sameAsSet.add(u.toString());
      }
    } catch {
      // Ignore invalid URLs
    }
  });
  const sameAsLinks = Array.from(sameAsSet);

  // Extract H2 headings for llms.txt & starter FAQ
  const h2Topics = $("h2")
    .map((_, el) => $(el).text().replace(/\s+/g, " ").trim())
    .get()
    .filter((t) => t.length >= 3 && t.length <= 120)
    .slice(0, 8);

  // Extract real FAQ pairs if present on page
  const faqPairs: Array<{ q: string; a: string }> = [];
  $("h2, h3, summary, dt").each((_, el) => {
    if (faqPairs.length >= 5) return false;
    const qText = $(el).text().replace(/\s+/g, " ").trim();
    if (!qText.endsWith("?") || qText.length < 10) return;
    const answerNode = $(el).next("p, dd, div");
    const aText = answerNode.text().replace(/\s+/g, " ").trim();
    if (aText.length >= 20) {
      faqPairs.push({ q: qText.slice(0, 160), a: aText.slice(0, 400) });
    }
  });

  const faqEntries =
    faqPairs.length > 0
      ? faqPairs
      : [
          {
            q: `What does ${siteName} do?`,
            a: summaryText.slice(0, 320),
          },
          {
            q: `Who is ${siteName} built for?`,
            a: `[Add a concise 1–2 sentence answer explaining your ideal users and pricing/availability on ${hostName}.]`,
          },
        ];

  const orgNode: Record<string, any> = {
    "@type": "Organization",
    "@id": `${origin}/#organization`,
    name: siteName,
    url: origin,
    description: summaryText.slice(0, 300),
  };
  if (ogImage) {
    orgNode.logo = ogImage.startsWith("http") ? ogImage : new URL(ogImage, origin).toString();
  }
  if (sameAsLinks.length > 0) {
    orgNode.sameAs = sameAsLinks;
  }

  const organizationJsonLd = JSON.stringify(
    {
      "@context": "https://schema.org",
      "@graph": [
        orgNode,
        {
          "@type": "WebSite",
          "@id": `${origin}/#website`,
          name: siteName,
          url: origin,
          publisher: { "@id": `${origin}/#organization` },
        },
        {
          "@type": "WebPage",
          "@id": `${finalUrl}#webpage`,
          url: finalUrl,
          name: title || siteName,
          description: summaryText.slice(0, 300),
          isPartOf: { "@id": `${origin}/#website` },
        },
      ],
    },
    null,
    2,
  );

  const faqJsonLd = JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqEntries.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.a,
        },
      })),
    },
    null,
    2,
  );

  // Build llms.txt markdown
  const llmsLines: string[] = [
    `# ${siteName}`,
    "",
    `> ${summaryText}`,
    "",
    "## Primary Page",
    `- [${title || siteName}](${finalUrl}): ${summaryText.slice(0, 180)}`,
  ];

  if (h2Topics.length > 0) {
    llmsLines.push("", "## Page Sections");
    for (const topic of h2Topics) {
      llmsLines.push(`- ${topic}`);
    }
  }

  const liveSampled = sampledPages.filter((p) => p.status >= 200 && p.status < 400);
  if (liveSampled.length > 0) {
    llmsLines.push("", "## Key Internal Pages");
    for (const p of liveSampled) {
      llmsLines.push(`- [${p.title || p.url}](${p.url})`);
    }
  }

  const sitemapTarget = crawlHealth?.sitemapUrl || `${origin}/sitemap.xml`;
  llmsLines.push("", "## Machine-Readable Resources", `- Sitemap: ${sitemapTarget}`, `- Origin: ${origin}`);
  if (sameAsLinks.length > 0) {
    for (const link of sameAsLinks.slice(0, 4)) {
      llmsLines.push(`- Profile: ${link}`);
    }
  }

  const effectiveTitle = (title || `${h1Texts[0] || siteName} — Official Site`).slice(0, 60);
  const effectiveDesc = summaryText.slice(0, 158);
  const headMetaLines = [
    `<title>${escapeHtmlAttr(effectiveTitle)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(effectiveDesc)}" />`,
    `<meta name="robots" content="index, follow" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(finalUrl)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(effectiveTitle)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(effectiveDesc)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(finalUrl)}" />`,
    ogImage ? `<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />` : null,
  ].filter(Boolean);

  return {
    llmsTxt: llmsLines.join("\n") + "\n",
    organizationJsonLd,
    faqJsonLd,
    headMetaSnippet: headMetaLines.join("\n"),
    detectedSchemaTypes: Array.from(schemaTypes),
    sameAsLinks,
  };
}

function buildHeadingOutline($: cheerio.CheerioAPI): string[] {
  const outline: string[] = [];
  $("h1, h2, h3").each((_, el) => {
    const tag = (el as any).tagName?.toUpperCase?.() ?? "H?";
    const text = $(el).text().replace(/\s+/g, " ").trim();
    if (text) outline.push(`${tag}: ${text.slice(0, 120)}`);
  });
  return outline.slice(0, 40);
}

function buildActionPlan(
  issues: IssueDetail[],
  recommendations: RecommendationDetail[],
  ai: AiVisibilityResult,
): ActionItem[] {
  const plan: ActionItem[] = [];

  // Critical issues → critical actions.
  for (const issue of issues.filter((i) => i.severity === "critical")) {
    plan.push({
      priority: "critical",
      title: `Fix: ${issue.title}`,
      steps: [issue.description, issue.fixExample ?? ""].filter(Boolean),
      estimatedImpact: 90,
      category: issue.category,
    });
  }

  // High-impact recommendations → important actions.
  for (const rec of recommendations
    .filter((r) => r.priority === "high")
    .slice(0, 5)) {
    plan.push({
      priority: "important",
      title: rec.title,
      steps: [rec.description],
      estimatedImpact: Math.max(40, rec.estimatedImpact),
      category: rec.category,
    });
  }

  // Weak AI-visibility categories → important/nice-to-have actions.
  const weakCategories = ai.aiVisibilityCategories
    .filter((c) => c.status !== "strong" && c.recommendations.length > 0)
    .sort((a, b) => a.score - b.score)
    .slice(0, 5);
  for (const cat of weakCategories) {
    plan.push({
      priority: cat.status === "weak" ? "important" : "nice-to-have",
      title: `Improve ${cat.label} (${cat.score}/100)`,
      steps: cat.recommendations.slice(0, 3),
      estimatedImpact: cat.status === "weak" ? 60 : 35,
      category: "AI Visibility",
    });
  }

  const order = { critical: 0, important: 1, "nice-to-have": 2 };
  return plan
    .sort(
      (a, b) =>
        order[a.priority] - order[b.priority] ||
        b.estimatedImpact - a.estimatedImpact,
    )
    .slice(0, 12);
}

function buildSummary(
  seoScore: number,
  aiScore: number,
  issues: IssueDetail[],
  actionPlan: ActionItem[],
): AnalysisSummary {
  const criticalCount = issues.filter((i) => i.severity === "critical").length;

  const seoBand = seoScore >= 80 ? "strong" : seoScore >= 60 ? "moderate" : "weak";
  const aiBand = aiScore >= 70 ? "strong" : aiScore >= 40 ? "developing" : "weak";

  const headline =
    `This page has ${seoBand} technical SEO (${seoScore}/100) and ${aiBand} AI visibility (${aiScore}/100).` +
    (criticalCount > 0
      ? ` ${criticalCount} critical issue${criticalCount === 1 ? " needs" : "s need"} attention first.`
      : " No critical issues detected — focus on the opportunities below.");

  return {
    headline,
    criticalCount,
    topActions: actionPlan.slice(0, 3).map((a) => a.title),
  };
}

// ======================================================
// YOUTUBE / INSTAGRAM REAL METADATA & AI VISIBILITY AUDITS
// ======================================================

async function analyzeYouTube(
  url: string,
  onProgress?: AnalysisStageCallback,
): Promise<SeoAnalysisResult> {
  onProgress?.("fetch", 20, "Fetching YouTube page metadata & oEmbed");
  await validatePublicUrl(url);

  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  if (!host.includes("youtube.com") && !host.includes("youtu.be")) {
    throw new Error("Please enter a valid YouTube video or channel URL (youtube.com or youtu.be).");
  }

  const [pageData, oembedRes] = await Promise.all([
    fetchPage(url, 12_000),
    fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null) as Promise<{ title?: string; author_name?: string; author_url?: string; thumbnail_url?: string } | null>,
  ]);

  onProgress?.("lighthouse", 55, "Inspecting title, description, tags & chapters");

  const html = pageData?.html || "";
  const finalUrl = pageData?.finalUrl || url;
  const $raw = html ? cheerio.load(html) : cheerio.load("<html><head></head><body></body></html>");

  let fullDesc = "";
  const descMatch = html.match(/"shortDescription":"((?:\\.|[^"\\])*)"/);
  if (descMatch?.[1]) {
    try {
      fullDesc = JSON.parse(`"${descMatch[1]}"`);
    } catch {
      fullDesc = descMatch[1];
    }
  }

  const title =
    oembedRes?.title ||
    $raw('meta[property="og:title"]').attr("content")?.trim() ||
    $raw("title").first().text().replace(/\s*-\s*YouTube$/i, "").trim();
  const description =
    fullDesc ||
    $raw('meta[name="description"]').attr("content")?.trim() ||
    $raw('meta[property="og:description"]').attr("content")?.trim() ||
    "";
  const authorName = oembedRes?.author_name || $raw('link[itemprop="name"]').attr("content")?.trim() || "YouTube Creator";
  const thumbnailUrl = oembedRes?.thumbnail_url || $raw('meta[property="og:image"]').attr("content")?.trim() || "";
  const rawKeywords = $raw('meta[name="keywords"]').attr("content")?.trim() || "";
  const tags = rawKeywords ? rawKeywords.split(",").map((t) => t.trim()).filter(Boolean) : [];
  const hashtags = (description.match(/#[\w-]+/g) || []).slice(0, 10);
  const chapters = (description.match(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g) || []).length;
  const descLinks = (description.match(/https?:\/\/\S+/g) || []).length;
  const wordCount = description.split(/\s+/).filter((w) => w.length > 1).length;

  const issues: IssueDetail[] = [];
  const recommendations: RecommendationDetail[] = [];

  if (!title) {
    issues.push({
      category: "Meta Tags",
      severity: "critical",
      title: "Could not detect video/channel title",
      description: `No public YouTube title was returned for ${finalUrl}.`,
      whyItMatters: "YouTube search and AI video summaries rely on a clear, front-loaded title.",
      affectedUrl: finalUrl,
      element: null,
      lineNumber: null,
      fixExample: null,
      helpUrl: null,
    });
  } else if (title.length < 30 || title.length > 75) {
    issues.push({
      category: "Meta Tags",
      severity: "warning",
      title: title.length < 30 ? `YouTube title is short (${title.length} chars)` : `YouTube title may truncate (${title.length} chars)`,
      description: `Current title ("${title}") is ${title.length} characters. Aim for 45–70 characters with the core keyword near the start.`,
      whyItMatters: "YouTube truncates long titles in browse/search feeds while very short titles miss secondary search keywords.",
      affectedUrl: finalUrl,
      element: title,
      lineNumber: null,
      fixExample: null,
      helpUrl: null,
    });
  }

  if (wordCount < 60) {
    issues.push({
      category: "Content Structure",
      severity: "warning",
      title: `Short description (${wordCount} words)`,
      description: `Extracted ${wordCount} words from ${finalUrl}. Write 150+ words summarizing topics covered, tools mentioned, and viewer takeaways.`,
      whyItMatters: "AI answer engines and Google Video search parse descriptions to understand video answers when transcripts aren't fetched.",
      affectedUrl: finalUrl,
      element: null,
      lineNumber: null,
      fixExample: null,
      helpUrl: null,
    });
    recommendations.push({
      priority: "high",
      category: "Content Structure",
      title: "Expand YouTube description above 150 words",
      description: "Put your key answer in the first 2 lines, then add chapters, key takeaways, and reference links.",
      estimatedImpact: 78,
      dismissed: false,
    });
  }

  if (chapters < 2) {
    recommendations.push({
      priority: "high",
      category: "AI Citation Readiness",
      title: "Add timestamped chapters (00:00 Intro, 01:15 Steps...)",
      description: "Google Key Moments and AI engines cite exact segments when timestamped chapters exist in the description.",
      estimatedImpact: 74,
      dismissed: false,
    });
  }

  if (tags.length + hashtags.length === 0) {
    issues.push({
      category: "Entity Signals",
      severity: "info",
      title: "No video tags or hashtags detected",
      description: "Zero topic tags or #hashtags were extracted from this YouTube page.",
      whyItMatters: "2–3 focused #hashtags help categorize niche topics for YouTube search and discovery.",
      affectedUrl: finalUrl,
      element: null,
      lineNumber: null,
      fixExample: null,
      helpUrl: null,
    });
  }

  let seoScore = 92;
  if (!title) seoScore -= 25;
  else if (title.length < 30 || title.length > 75) seoScore -= 8;
  if (wordCount < 60) seoScore -= 14;
  if (chapters < 2) seoScore -= 8;
  if (descLinks === 0) seoScore -= 5;
  if (tags.length + hashtags.length === 0) seoScore -= 5;
  seoScore = Math.max(25, Math.min(100, seoScore));

  onProgress?.("ai", 78, "Scoring AI video discoverability & VideoObject schema");

  const videoSchema = JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": "VideoObject",
      name: title || finalUrl,
      description: (description || `Video by ${authorName}`).slice(0, 300),
      thumbnailUrl: thumbnailUrl || undefined,
      url: finalUrl,
      author: { "@type": "Person", name: authorName },
    },
    null,
    2,
  );

  const syntheticHtml = `<!doctype html><html lang="en"><head><title>${escapeHtmlAttr(title || finalUrl)}</title><meta name="description" content="${escapeHtmlAttr(description.slice(0, 160))}" /><link rel="canonical" href="${escapeHtmlAttr(finalUrl)}" /><script type="application/ld+json">${videoSchema}</script></head><body><main><h1>${escapeHtmlAttr(title || finalUrl)}</h1><p>Creator: ${escapeHtmlAttr(authorName)}</p><p>${escapeHtmlAttr(description.slice(0, 1500))}</p></main></body></html>`;
  const $syn = cheerio.load(syntheticHtml);
  const ai = analyzeAiVisibility($syn, finalUrl, 85, 85);

  onProgress?.("assets", 94, "Generating VideoObject JSON-LD & llms.txt");

  const actionPlan = buildActionPlan(issues, recommendations, ai);
  const summary = buildSummary(seoScore, ai.aiVisibilityScore, issues, actionPlan);
  const aiAssets: AiAssets = {
    llmsTxt: `# ${title || "YouTube Video"}\n\n> Creator: ${authorName}\n\n- URL: ${finalUrl}\n- Words in description: ${wordCount}\n- Timestamps detected: ${chapters}\n`,
    organizationJsonLd: videoSchema,
    faqJsonLd: JSON.stringify(
      {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: `What is "${title || "this video"}" about?`,
            acceptedAnswer: {
              "@type": "Answer",
              text: (description || `Published by ${authorName} on YouTube.`).slice(0, 320),
            },
          },
        ],
      },
      null,
      2,
    ),
    headMetaSnippet: `<meta property="og:title" content="${escapeHtmlAttr(title)}" />\n<meta property="og:description" content="${escapeHtmlAttr(description.slice(0, 158))}" />\n<meta property="og:url" content="${escapeHtmlAttr(finalUrl)}" />${thumbnailUrl ? `\n<meta property="og:image" content="${escapeHtmlAttr(thumbnailUrl)}" />` : ""}`,
    detectedSchemaTypes: ["VideoObject"],
    sameAsLinks: oembedRes?.author_url ? [oembedRes.author_url] : [],
  };

  return {
    seoScore,
    performanceScore: null,
    accessibilityScore: null,
    bestPracticesScore: null,
    metaTitle: title || null,
    metaDescription: description ? description.slice(0, 160) : null,
    h1Count: title ? 1 : 0,
    h2Count: chapters >= 2 ? chapters : 0,
    wordCount,
    internalLinks: descLinks,
    externalLinks: descLinks,
    imagesMissingAlt: 0,
    pageLoadScore: null,
    mobileScore: null,
    pageCount: 1,
    lcp: "N/A",
    cls: "N/A",
    fcp: "N/A",
    tti: "N/A",
    speedIndex: "N/A",
    issues,
    recommendations,
    ...ai,
    summary,
    actionPlan,
    aiAssets,
    llmSummary: null,
  };
}

async function analyzeInstagram(
  url: string,
  onProgress?: AnalysisStageCallback,
): Promise<SeoAnalysisResult> {
  onProgress?.("fetch", 20, "Fetching public Instagram Open Graph metadata");
  await validatePublicUrl(url);

  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  if (!host.includes("instagram.com")) {
    throw new Error("Please enter a valid Instagram profile, post, or reel URL (instagram.com).");
  }

  let pageData = await fetchPage(url, 10_000);
  let html = pageData?.html || "";
  if (!html) {
    html = (await fetchRenderedHtml(url, 10_000)) || "";
  }

  onProgress?.("lighthouse", 55, "Analyzing profile bio, caption & link metadata");

  const finalUrl = pageData?.finalUrl || url;
  const $raw = html ? cheerio.load(html) : cheerio.load("<html><head></head><body></body></html>");

  const ogTitle = $raw('meta[property="og:title"]').attr("content")?.trim() || "";
  const title = ogTitle || $raw("title").first().text().trim();
  const description =
    $raw('meta[name="description"]').attr("content")?.trim() ||
    $raw('meta[property="og:description"]').attr("content")?.trim() ||
    "";
  const ogImage = $raw('meta[property="og:image"]').attr("content")?.trim() || "";

  const isLoginGated = !title || /^login\b/i.test(title);
  const hashtags = (description.match(/#[\w.]+/g) || []).slice(0, 15);
  const wordCount = description.split(/\s+/).filter((w) => w.length > 1).length;

  const issues: IssueDetail[] = [];
  const recommendations: RecommendationDetail[] = [];

  if (isLoginGated) {
    issues.push({
      category: "Crawlability",
      severity: "warning",
      title: "Instagram login wall limited server-side extraction",
      description: `Instagram gated ${finalUrl} behind a login screen during server fetch, hiding full caption and bio signals.`,
      whyItMatters: "When Instagram blocks public bots, AI engines rely on third-party mentions and linked websites for brand facts.",
      affectedUrl: finalUrl,
      element: null,
      lineNumber: null,
      fixExample: null,
      helpUrl: null,
    });
    recommendations.push({
      priority: "high",
      category: "Entity Signals",
      title: "Cross-link your Instagram handle from your main website's JSON-LD sameAs",
      description: "Add your Instagram URL inside Organization.sameAs on your homepage so Google and AI assistants verify ownership even when Instagram blocks crawlers.",
      estimatedImpact: 82,
      dismissed: false,
    });
  } else {
    if (wordCount < 25) {
      recommendations.push({
        priority: "medium",
        category: "Content Structure",
        title: "Add clearer keyword context in bio/caption",
        description: `Only ${wordCount} words were extracted from ${finalUrl}. Include clear brand + niche terms and a descriptive link CTA.`,
        estimatedImpact: 64,
        dismissed: false,
      });
    }
    if (hashtags.length === 0) {
      recommendations.push({
        priority: "low",
        category: "Entity Signals",
        title: "Include 3–5 topic-relevant hashtags in posts/Reels",
        description: "Relevant keywords and hashtags improve Instagram search indexing and topic classification.",
        estimatedImpact: 45,
        dismissed: false,
      });
    }
  }

  let seoScore = isLoginGated ? 48 : 84;
  if (!isLoginGated && wordCount < 25) seoScore -= 12;
  if (!isLoginGated && !ogImage) seoScore -= 8;
  seoScore = Math.max(25, Math.min(100, seoScore));

  onProgress?.("ai", 80, "Scoring entity linkage & AI discoverability");

  const handle = parsed.pathname.split("/").filter(Boolean)[0] || "instagram";
  const socialJsonLd = JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      url: finalUrl,
      name: title || `@${handle} on Instagram`,
      description: description || `Official Instagram presence for ${handle}`,
    },
    null,
    2,
  );

  const syntheticHtml = `<!doctype html><html lang="en"><head><title>${escapeHtmlAttr(title || `@${handle}`)}</title><meta name="description" content="${escapeHtmlAttr(description.slice(0, 160))}" /><link rel="canonical" href="${escapeHtmlAttr(finalUrl)}" /><script type="application/ld+json">${socialJsonLd}</script></head><body><main><h1>${escapeHtmlAttr(title || `@${handle}`)}</h1><p>${escapeHtmlAttr(description)}</p></main></body></html>`;
  const $syn = cheerio.load(syntheticHtml);
  const ai = analyzeAiVisibility($syn, finalUrl, 80, 80);

  onProgress?.("assets", 94, "Building ProfilePage schema & AI Readiness Kit");

  const actionPlan = buildActionPlan(issues, recommendations, ai);
  const summary = buildSummary(seoScore, ai.aiVisibilityScore, issues, actionPlan);
  const aiAssets: AiAssets = {
    llmsTxt: `# ${title || `@${handle}`}\n\n> ${description || `Instagram profile/post (${finalUrl})`}\n\n- Canonical: ${finalUrl}\n- Status: ${isLoginGated ? "Login-gated on server fetch" : "Public metadata accessible"}\n`,
    organizationJsonLd: socialJsonLd,
    faqJsonLd: JSON.stringify(
      {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: [
          {
            "@type": "Question",
            name: `Where can people find @${handle} officially?`,
            acceptedAnswer: {
              "@type": "Answer",
              text: `${title || `@${handle}`} is published at ${finalUrl}. Link this profile from your website's Organization schema sameAs array.`,
            },
          },
        ],
      },
      null,
      2,
    ),
    headMetaSnippet: `<!-- Add on your website to connect Instagram to AI entity graphs -->\n<link rel="me" href="${escapeHtmlAttr(finalUrl)}" />`,
    detectedSchemaTypes: [],
    sameAsLinks: [finalUrl],
  };

  return {
    seoScore,
    performanceScore: null,
    accessibilityScore: null,
    bestPracticesScore: null,
    metaTitle: title || null,
    metaDescription: description ? description.slice(0, 160) : null,
    h1Count: title ? 1 : 0,
    h2Count: 0,
    wordCount,
    internalLinks: 0,
    externalLinks: 0,
    imagesMissingAlt: 0,
    pageLoadScore: null,
    mobileScore: null,
    pageCount: 1,
    lcp: "N/A",
    cls: "N/A",
    fcp: "N/A",
    tti: "N/A",
    speedIndex: "N/A",
    issues,
    recommendations,
    ...ai,
    summary,
    actionPlan,
    aiAssets,
    llmSummary: null,
  };
}