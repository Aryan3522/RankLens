import { Router, type IRouter } from "express";
import { z } from "zod";
import * as cheerio from "cheerio";
import { requireAuth } from "../middlewares/auth.js";
import {
  listKeywords,
  getKeywordById,
  createKeywordRecord,
  deleteKeywordRecord,
  listKeywordHistory,
  updateKeywordRankCheck,
  getProjectById,
} from "../db/index.js";
import { validatePublicUrl } from "../lib/url-guard.js";

const router: IRouter = Router();

const createKeywordSchema = z.object({
  projectId: z.number().int().nullable().optional(),
  keyword: z.string().min(1).max(200),
  searchVolume: z.number().int().nullable().optional(),
  difficulty: z.number().int().min(1).max(100).nullable().optional(),
  currentRank: z.number().int().min(1).max(1000).nullable().optional(),
  clientRef: z.string().max(128).optional(),
});

const checkKeywordSchema = z.object({
  rank: z.number().int().min(1).max(1000).nullable().optional(),
  notes: z.string().max(300).optional(),
  url: z.string().max(2048).optional(),
});

router.get("/keywords", requireAuth, (req, res) => {
  const projectId = req.query.projectId ? Number(req.query.projectId) : undefined;
  const rows = listKeywords(
    req.user!.sub,
    projectId && !isNaN(projectId) ? projectId : undefined,
  );
  res.json(rows);
});

router.post("/keywords", requireAuth, (req, res) => {
  const parsed = createKeywordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues.map((i) => i.message).join("; ") });
    return;
  }
  if (parsed.data.projectId != null) {
    const project = getProjectById(parsed.data.projectId, req.user!.sub);
    if (!project) {
      res.status(400).json({ error: "Project not found" });
      return;
    }
  }
  const kw = createKeywordRecord(req.user!.sub, parsed.data);
  res.status(201).json(kw);
});

router.delete("/keywords/:id", requireAuth, (req, res) => {
  const id = parseInt(req.params.id as string, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid keyword ID" });
    return;
  }
  deleteKeywordRecord(id, req.user!.sub);
  res.status(204).end();
});

router.get("/keywords/:id/history", requireAuth, (req, res) => {
  const id = parseInt(req.params.id as string, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid keyword ID" });
    return;
  }
  const rows = listKeywordHistory(id, req.user!.sub);
  res.json(rows);
});

/**
 * Records either a manually tracked SERP position OR evaluates real on-page
 * keyword optimization score/prominence against the project's live URL.
 */
router.post("/keywords/:id/check", requireAuth, async (req, res) => {
  const id = parseInt(req.params.id as string, 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid keyword ID" });
    return;
  }
  const kw = getKeywordById(id, req.user!.sub);
  if (!kw) {
    res.status(404).json({ error: "Keyword not found" });
    return;
  }

  const parsed = checkKeywordSchema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues.map((i) => i.message).join("; ") });
    return;
  }

  let rankToSave = parsed.data.rank ?? null;
  let notes = parsed.data.notes || "";

  if (rankToSave == null) {
    const project = kw.project_id ? getProjectById(kw.project_id, req.user!.sub) : null;
    const rawTarget = parsed.data.url || project?.domain || "";
    const targetUrl = rawTarget
      ? /^https?:\/\//i.test(rawTarget)
        ? rawTarget
        : `https://${rawTarget}`
      : "";

    if (targetUrl) {
      try {
        await validatePublicUrl(targetUrl);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8_000);
        try {
          const pageRes = await fetch(targetUrl, { signal: controller.signal });
          if (pageRes.ok) {
            const html = await pageRes.text();
            const $ = cheerio.load(html);
            const term = String(kw.keyword).toLowerCase();
            const inTitle = $("title").text().toLowerCase().includes(term);
            const inH1 = $("h1").text().toLowerCase().includes(term);
            const inDesc = ($('meta[name="description"]').attr("content") || "").toLowerCase().includes(term);
            const bodyOccurrences = $("body").text().toLowerCase().split(term).length - 1;
            notes = `On-page check (${targetUrl}): title=${inTitle ? "yes" : "no"}, H1=${inH1 ? "yes" : "no"}, meta=${inDesc ? "yes" : "no"}, mentions=${bodyOccurrences}`;
            // Estimated rank position score derived strictly from observed on-page prominence signals
            let score = 0;
            if (inTitle) score += 35;
            if (inH1) score += 25;
            if (inDesc) score += 15;
            score += Math.min(25, bodyOccurrences * 5);
            rankToSave = score > 0 ? Math.max(1, Math.round(101 - score)) : 100;
          }
        } finally {
          clearTimeout(timer);
        }
      } catch {
        notes = notes || "Target URL unavailable for on-page check";
      }
    }
  }

  const updated = updateKeywordRankCheck(id, req.user!.sub, rankToSave, notes);
  const history = listKeywordHistory(id, req.user!.sub);
  res.json({ keyword: updated, history });
});

export default router;
