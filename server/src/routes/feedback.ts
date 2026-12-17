import { Router, type IRouter } from "express";
import { z } from "zod";
import { optionalAuth } from "../middlewares/auth.js";
import { createFeedback, listPublicFeedback, type FeedbackRow } from "../db/index.js";

const router: IRouter = Router();

const createFeedbackSchema = z.object({
  name: z.string().max(80).optional().default(""),
  role: z.string().max(100).optional().default(""),
  liked: z.string().max(500).optional().default(""),
  improve: z.string().max(500).optional().default(""),
  rating: z.number().int().min(1).max(5).optional().default(5),
  tags: z.array(z.string().max(40)).max(3).optional().default([]),
  clientDeviceId: z.string().max(128).optional().default(""),
});

function toPublicItem(row: FeedbackRow, userId?: string, deviceId?: string) {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    liked: row.liked,
    improve: row.improve,
    rating: row.rating,
    tags: row.tags,
    createdAt: row.created_at.slice(0, 10),
    yours: Boolean(
      (userId && row.user_id === userId) ||
        (deviceId && row.client_device_id === deviceId),
    ),
  };
}

router.get("/feedback", optionalAuth, (req, res) => {
  const limit = Number(req.query.limit) || 30;
  const deviceId = String(req.headers["x-client-device"] || "").trim().slice(0, 128);
  const rows = listPublicFeedback(limit);
  res.json({
    items: rows.map((row) => toPublicItem(row, req.user?.sub, deviceId)),
  });
});

router.post("/feedback", optionalAuth, (req, res) => {
  const parsed = createFeedbackSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues.map((i) => i.message).join("; ") });
    return;
  }

  const liked = parsed.data.liked.trim();
  const improve = parsed.data.improve.trim();
  if (!liked && !improve) {
    res.status(400).json({ error: "Please share what you liked or what we can improve." });
    return;
  }

  const deviceId =
    String(req.headers["x-client-device"] || "").trim().slice(0, 128) ||
    parsed.data.clientDeviceId.trim().slice(0, 128);

  const created = createFeedback({
    userId: req.user?.sub ?? null,
    name: parsed.data.name.trim() || "Anonymous visitor",
    role: parsed.data.role.trim() || "RankLens user",
    liked,
    improve,
    rating: parsed.data.rating,
    tags: parsed.data.tags.map((t) => t.trim()).filter(Boolean).slice(0, 3),
    clientDeviceId: deviceId || null,
  });

  res.status(201).json({
    item: toPublicItem(created, req.user?.sub, deviceId),
  });
});

export default router;
