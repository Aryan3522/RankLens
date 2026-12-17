import { Router, type IRouter, type Request, type Response } from "express";
import { requireAuth, requireAdmin } from "../middlewares/auth.js";
import {
  listAllUsers,
  listPayments,
  listSubscriptions,
  approvePayment,
  declinePayment,
  getPaymentStats,
  getUsersCount,
  listAllFeedback,
  updateFeedbackStatus,
  deleteFeedbackById,
} from "../db/index.js";

const router: IRouter = Router();

router.use(requireAuth, requireAdmin);

router.get("/users", async (req: Request, res: Response) => {
  const users = listAllUsers();
  res.json({ users, total: users.length });
});

router.get("/payments", async (req: Request, res: Response) => {
  const limit = Number(req.query.limit) || 50;
  const offset = Number(req.query.offset) || 0;
  const result = listPayments(limit, offset);
  res.json(result);
});

router.get("/subscriptions", async (req: Request, res: Response) => {
  const limit = Number(req.query.limit) || 50;
  const offset = Number(req.query.offset) || 0;
  const result = listSubscriptions(limit, offset);
  res.json(result);
});

router.get("/stats", async (req: Request, res: Response) => {
  const paymentStats = getPaymentStats();
  const totalUsers = getUsersCount();
  res.json({ ...paymentStats, totalUsers });
});

router.post("/payments/:id/approve", async (req: Request, res: Response) => {
  const id = req.params.id as string;
  if (!id) { res.status(400).json({ error: "Missing payment ID" }); return; }
  approvePayment(id);
  res.json({ success: true });
});

router.post("/payments/:id/decline", async (req: Request, res: Response) => {
  const id = req.params.id as string;
  if (!id) { res.status(400).json({ error: "Missing payment ID" }); return; }
  declinePayment(id);
  res.json({ success: true });
});

router.get("/feedback", async (req: Request, res: Response) => {
  const limit = Number(req.query.limit) || 100;
  const feedback = listAllFeedback(limit);
  res.json({ feedback, total: feedback.length });
});

router.patch("/feedback/:id", async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const status = req.body?.status;
  if (!id || (status !== "published" && status !== "hidden")) {
    res.status(400).json({ error: "Invalid feedback status" });
    return;
  }
  updateFeedbackStatus(id, status);
  res.json({ success: true, status });
});

router.delete("/feedback/:id", async (req: Request, res: Response) => {
  const id = req.params.id as string;
  if (!id) { res.status(400).json({ error: "Missing feedback ID" }); return; }
  deleteFeedbackById(id);
  res.json({ success: true });
});

export default router;
