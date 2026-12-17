import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Download, Search, Brain, Sparkles, CheckCircle2, Loader2, XCircle,
} from "lucide-react";

const STEPS = [
  { key: "fetch", label: "Fetching DOM, robots.txt & sitemap.xml", icon: Download },
  { key: "lighthouse", label: "Running Core Web Vitals & internal crawl", icon: Search },
  { key: "ai", label: "Scoring 12 AI visibility & E-E-A-T signals", icon: Brain },
  { key: "assets", label: "Synthesizing action plan & AI Readiness Kit", icon: Sparkles },
];

const STAGE_INDEX: Record<string, number> = {
  queued: 0,
  fetch: 0,
  lighthouse: 1,
  ai: 2,
  assets: 3,
  completed: 4,
};

const FALLBACK_STEP_MS = 3500;

export function AnalysisProgress({
  status,
  stage,
  progress,
  message,
}: {
  status?: string;
  stage?: string | null;
  progress?: number | null;
  message?: string | null;
}) {
  const isRunning = status === "running" || status === "queued" || status == null;
  const isFailed = status === "failed";
  const isDone = status === "completed";

  const hasLiveStage = Boolean(stage && stage in STAGE_INDEX);
  const [fallbackActive, setFallbackActive] = useState(0);

  useEffect(() => {
    if (!isRunning || hasLiveStage) return;
    const id = setInterval(() => {
      setFallbackActive((prev) => Math.min(prev + 1, STEPS.length - 1));
    }, FALLBACK_STEP_MS);
    return () => clearInterval(id);
  }, [isRunning, hasLiveStage]);

  const active = hasLiveStage ? STAGE_INDEX[stage!]! : fallbackActive;
  const pct = isDone
    ? 100
    : typeof progress === "number" && progress > 0
      ? Math.min(98, progress)
      : Math.min(85, Math.round(((active + 1) / STEPS.length) * 75));

  return (
    <div className="w-full max-w-md mx-auto space-y-4">
      {isRunning && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="truncate font-medium text-cyan-300">
              {message || STEPS[Math.min(active, STEPS.length - 1)]?.label}
            </span>
            <span className="font-mono font-bold tabular-nums">{pct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full border border-white/10 bg-black/40">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-purple-500 transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      )}

      <div className="space-y-3">
        {STEPS.map((step, i) => {
          const complete = isDone || i < active;
          const current = isRunning && i === active;
          const Icon = step.icon;

          const state = isFailed && i >= active ? "failed" : complete ? "done" : current ? "current" : "pending";

          return (
            <motion.div
              key={step.key}
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.06 }}
              className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition-colors duration-500 ${
                state === "done"
                  ? "border-emerald-500/30 bg-emerald-500/5"
                  : state === "current"
                    ? "border-cyan-500/40 bg-cyan-500/10 shadow-[0_0_20px_rgba(6,182,212,0.12)]"
                    : state === "failed"
                      ? "border-red-500/30 bg-red-500/5"
                      : "border-white/5 bg-white/[0.02]"
              }`}
            >
              <div className="shrink-0">
                {state === "done" ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                ) : state === "current" ? (
                  <Loader2 className="w-5 h-5 text-cyan-400 animate-spin" />
                ) : state === "failed" ? (
                  <XCircle className="w-5 h-5 text-red-400" />
                ) : (
                  <Icon className="w-5 h-5 text-muted-foreground/40" />
                )}
              </div>
              <span
                className={`text-sm font-medium tracking-tight ${
                  state === "done"
                    ? "text-emerald-300"
                    : state === "current"
                      ? "text-cyan-200"
                      : state === "failed"
                        ? "text-red-300"
                        : "text-muted-foreground/50"
                }`}
              >
                {step.label}
              </span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
