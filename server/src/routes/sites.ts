import { Router, type IRouter } from "express";
import { z } from "zod";
import * as cheerio from "cheerio";
import { requireAuth, requirePlan } from "../middlewares/auth.js";
import {
  createSite,
  getUserSites,
  getSiteById,
  deleteSite,
  verifySite,
  createSubmission,
  getUserSubmissions,
  getSubmissionStats,
  getDetailedSubmissionStats,
  updateSubmissionStatus,
} from "../db/index.js";
import { submitUrl } from "../lib/indexnow-service.js";
import { validatePublicUrl, UnsafeUrlError } from "../lib/url-guard.js";
import { fetchRenderedHtml } from "../lib/seo-analyzer.js";
import { logger } from "../lib/logger.js";

const router: IRouter = Router();

// All indexing routes require auth + Pro or Enterprise plan (scoped to this router's paths)
router.use(["/sites", "/submissions", "/submit"], requireAuth, requirePlan("pro", "enterprise"));

const addSiteSchema = z.object({
  domain: z.string().min(1).max(255),
});

const submitUrlSchema = z.object({
  url: z.string().trim().url(),
  platform: z.string().min(1),
  googleCreds: z.any().optional(),
});

// List user's sites
router.get("/sites", (req, res) => {
  const sites = getUserSites(req.user!.sub);
  res.json(sites);
});

// Add a site
router.post("/sites", (req, res) => {
  const parsed = addSiteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Domain is required" });
    return;
  }
  try {
    const site = createSite(req.user!.sub, parsed.data.domain);
    res.status(201).json(site);
  } catch {
    res.status(500).json({ error: "Failed to add site" });
  }
});

// Delete a site
router.delete("/sites/:id", (req, res) => {
  const id = req.params.id as string;
  const site = getSiteById(id);
  if (!site) {
    res.status(404).json({ error: "Site not found" });
    return;
  }
  if (site.user_id !== req.user!.sub) {
    res.status(403).json({ error: "Unauthorized" });
    return;
  }
  deleteSite(id);
  res.status(204).end();
});

const generateSitemapSchema = z.object({
  url: z.string().min(1).max(2048),
});

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function normalizeSiteUrl(raw: string): string {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

async function fetchTextWithTimeout(url: string, timeoutMs = 10_000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "RankLensBot/1.0 (+https://ranklens.app)" },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function checkSiteOwnership(domain: string, token: string): Promise<{ ok: boolean; error?: string }> {
  const cleanDomain = domain.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  const candidates = [`https://${cleanDomain}`, `http://${cleanDomain}`];

  for (const base of candidates) {
    try {
      await validatePublicUrl(base);
    } catch (err) {
      if (err instanceof UnsafeUrlError) {
        return { ok: false, error: err.message };
      }
      continue;
    }

    const html = await fetchTextWithTimeout(base, 8_000);
    if (html) {
      const $ = cheerio.load(html);
      const foundMeta = $(`meta[name="ranklens-verification"]`)
        .toArray()
        .some((el) => $(el).attr("content")?.trim() === token);
      if (foundMeta) return { ok: true };
    }

    const wellKnown = await fetchTextWithTimeout(`${base}/.well-known/ranklens-verification.txt`, 6_000);
    if (wellKnown && wellKnown.trim().includes(token)) {
      return { ok: true };
    }
  }

  return {
    ok: false,
    error: `Could not find <meta name="ranklens-verification" content="${token}" /> on https://${cleanDomain} or /.well-known/ranklens-verification.txt.`,
  };
}

// Verify a site
router.post("/sites/:id/verify", async (req, res) => {
  const id = req.params.id as string;
  const site = getSiteById(id);
  if (!site) {
    res.status(404).json({ error: "Site not found" });
    return;
  }
  if (site.user_id !== req.user!.sub) {
    res.status(403).json({ error: "Unauthorized" });
    return;
  }
  if (!site.verification_token) {
    res.status(400).json({ error: "Verification token missing for this site" });
    return;
  }

  const check = await checkSiteOwnership(site.domain, site.verification_token);
  if (!check.ok) {
    res.json({ verified: false, error: check.error });
    return;
  }

  const updated = verifySite(id);
  res.json(updated);
});

// Generate XML sitemap from a public URL
router.post("/sites/generate-sitemap", async (req, res) => {
  const parsed = generateSitemapSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Valid site URL or domain is required" });
    return;
  }

  const normalized = normalizeSiteUrl(parsed.data.url);
  try {
    await validatePublicUrl(normalized);
  } catch (err) {
    res.status(400).json({ error: err instanceof UnsafeUrlError ? err.message : "Invalid public URL" });
    return;
  }

  const html = await fetchTextWithTimeout(normalized, 12_000);
  if (!html) {
    res.status(502).json({ error: `Could not fetch ${normalized} to discover URLs.` });
    return;
  }

  const origin = new URL(normalized).origin;
  const discovered = new Set<string>([normalized.replace(/#.*$/, "")]);

  const collectLinks = (markup: string) => {
    const $ = cheerio.load(markup);
    $("a[href]").each((_, el) => {
      if (discovered.size >= 50) return false;
      const rawHref = $(el).attr("href")?.trim();
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) {
        return;
      }
      try {
        const resolved = new URL(rawHref, origin);
        if (resolved.origin !== origin) return;
        resolved.hash = "";
        if (/\.(png|jpe?g|gif|svg|webp|ico|css|js|pdf|zip)$/i.test(resolved.pathname)) return;
        discovered.add(resolved.toString());
      } catch {
        // Ignore invalid href
      }
    });
  };

  collectLinks(html);
  if (discovered.size < 2) {
    const rendered = await fetchRenderedHtml(normalized, 12_000);
    if (rendered) collectLinks(rendered);
  }

  const urls = Array.from(discovered);
  const today = new Date().toISOString().slice(0, 10);
  const urlEntries = urls
    .map(
      (u, idx) =>
        `  <url>\n    <loc>${escapeXml(u)}</loc>\n    <lastmod>${today}</lastmod>\n    <priority>${idx === 0 ? "1.0" : "0.8"}</priority>\n  </url>`,
    )
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlEntries}\n</urlset>\n`;
  res.json({ xml, urls, count: urls.length });
});

// Get submissions
router.get("/submissions", (req, res) => {
  const limit = Math.min(parseInt(req.query.limit as string) || 10, 100);
  const submissions = getUserSubmissions(req.user!.sub, limit);
  const stats = getSubmissionStats(req.user!.sub);
  res.json({ submissions, stats });
});

// Detailed submission stats
router.get("/submissions/stats", (req, res) => {
  const stats = getDetailedSubmissionStats(req.user!.sub);
  res.json(stats);
});

// Submit a URL
router.post("/submit", async (req, res) => {
  const parsed = submitUrlSchema.safeParse(req.body);
  if (!parsed.success) {
    logger.error({ body: req.body, errors: parsed.error.issues }, "[/submit] Zod validation failed");
    res.status(400).json({ error: parsed.error.issues.map(i => `${i.path.join(".")}: ${i.message}`).join("; ") });
    return;
  }

  const { url, platform, googleCreds } = parsed.data;

  try {
    await validatePublicUrl(url);
  } catch (err) {
    res.status(400).json({ error: err instanceof UnsafeUrlError ? err.message : "Invalid public URL" });
    return;
  }

  try {
    const result = await submitUrl(url, platform, googleCreds);

    const subs = result.submissions || [result];

    const created = subs.map((s: any) => {
      const sub = createSubmission(req.user!.sub, url, s.platform, undefined);
      updateSubmissionStatus(sub.id, s.success ? "success" : "failed", s.message);
      return sub;
    });

    res.json({
      id: created[0]?.id,
      platform: result.platform,
      success: result.success,
      message: result.message,
      submissions: subs,
    });
  } catch (err: any) {
    const submission = createSubmission(req.user!.sub, url, platform, undefined);
    updateSubmissionStatus(submission.id, "failed", err.message);
    res.status(500).json({ error: err.message || "Submission failed" });
  }
});

export default router;
