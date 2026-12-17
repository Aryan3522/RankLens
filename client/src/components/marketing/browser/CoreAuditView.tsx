import { motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, ShieldAlert, Wrench } from "lucide-react";
import { AUDIT_ISSUES } from "../data";

const LIGHTHOUSE_SCORES = [
  { label: "Performance", score: 94, color: "#10B981" },
  { label: "SEO", score: 98, color: "#5E6AD2" },
  { label: "Accessibility", score: 96, color: "#3B82F6" },
  { label: "Best Practices", score: 92, color: "#06B6D4" },
];

/**
 * Clean, Linear/Stripe-inspired Technical Audit & Action Plan view.
 */
export function CoreAuditView() {
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-8 p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-6">
        <div>
          <div className="text-xs font-medium text-muted-foreground">Lighthouse + DOM Diagnostics</div>
          <h3 className="mt-1 text-2xl font-semibold tracking-tight">
            Technical Health &amp; Action Plan
          </h3>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-1 font-mono text-xs font-medium text-[#10B981]">
          <CheckCircle2 className="h-3.5 w-3.5" /> Verified audit
        </span>
      </div>

      {/* Hairline-divided Lighthouse Scores */}
      <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-border/80 bg-border/60 gap-px lg:grid-cols-4">
        {LIGHTHOUSE_SCORES.map((item, i) => (
          <motion.div
            key={item.label}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: i * 0.04 }}
            className="flex flex-col justify-between bg-background p-6"
          >
            <span className="text-xs font-medium text-muted-foreground">{item.label}</span>
            <div className="mt-4 flex items-baseline justify-between">
              <span className="text-3xl font-semibold tabular-nums" style={{ color: item.color }}>
                {item.score}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">/ 100</span>
            </div>
          </motion.div>
        ))}
      </div>

      {/* Prioritized Action Plan */}
      <div className="rounded-xl border border-border/80 bg-card/40">
        <div className="flex items-center justify-between border-b border-border/70 px-6 py-4">
          <h4 className="text-sm font-semibold">Prioritized Engineering Fixes Queue</h4>
          <span className="font-mono text-xs text-muted-foreground">{AUDIT_ISSUES.length} items</span>
        </div>

        <div className="divide-y divide-border/60 px-6">
          {AUDIT_ISSUES.map((issue, idx) => {
            const isCrit = issue.severity === "critical";
            const isImp = issue.severity === "important";
            return (
              <div key={issue.label} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs text-muted-foreground">0{idx + 1}</span>
                  {isCrit ? (
                    <ShieldAlert className="h-4 w-4 shrink-0 text-[#EF4444]" />
                  ) : isImp ? (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                  ) : (
                    <Wrench className="h-4 w-4 shrink-0 text-[#5E6AD2]" />
                  )}
                  <span className="text-xs font-medium text-foreground sm:text-sm">{issue.label}</span>
                </div>
                <span
                  className={
                    isCrit
                      ? "rounded-full bg-[#EF4444]/15 px-3 py-1 font-mono text-[10px] font-semibold uppercase text-[#EF4444]"
                      : isImp
                        ? "rounded-full bg-[#F59E0B]/15 px-3 py-1 font-mono text-[10px] font-semibold uppercase text-[#F59E0B]"
                        : "rounded-full bg-[#5E6AD2]/15 px-3 py-1 font-mono text-[10px] font-semibold uppercase text-[#5E6AD2]"
                  }
                >
                  {issue.severity}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
