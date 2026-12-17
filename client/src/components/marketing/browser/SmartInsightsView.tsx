import { motion } from "framer-motion";
import { ArrowUpRight, TrendingUp } from "lucide-react";
import { COMPARISON_ROWS } from "../data";

const OPPORTUNITY_BARS = [
  { label: "Jan", val: 42 },
  { label: "Feb", val: 55 },
  { label: "Mar", val: 49 },
  { label: "Apr", val: 68 },
  { label: "May", val: 62 },
  { label: "Jun", val: 79 },
  { label: "Jul", val: 64 },
  { label: "Aug", val: 88 },
  { label: "Sep", val: 74 },
  { label: "Oct", val: 85 },
  { label: "Nov", val: 94 },
  { label: "Dec", val: 82 },
];

const COMPETITORS = [
  { domain: "yourdomain.com", score: 89, delta: "+11", active: true },
  { domain: "competitor.com", score: 85, delta: "+2", active: false },
  { domain: "competitor2.com", score: 72, delta: "-1", active: false },
  { domain: "competitor3.com", score: 65, delta: "+4", active: false },
];

const GAPS = [
  { topic: "AI SEO benchmarks & methodology", potential: "+14 pts", volume: "18.4K", difficulty: "Low" },
  { topic: "Schema.org FAQPage + Article graph", potential: "+11 pts", volume: "12.1K", difficulty: "Quick win" },
  { topic: "Programmatic entity comparison hubs", potential: "+9 pts", volume: "24.7K", difficulty: "Medium" },
];

/**
 * Clean, Linear/Stripe-inspired Smart Insights & Competitive Intel view.
 */
export function SmartInsightsView() {
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-8 p-6 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-6">
        <div>
          <div className="text-xs font-medium text-muted-foreground">Growth Opportunities</div>
          <h3 className="mt-1 text-2xl font-semibold tracking-tight">
            Smart Insights &amp; Competitor Benchmarks
          </h3>
        </div>
        <div className="flex items-center gap-3 rounded-lg border border-border/80 bg-card/40 px-4 py-2 text-xs">
          <span className="text-muted-foreground">Content Gaps</span>
          <span className="font-mono text-base font-semibold tabular-nums">642</span>
          <span className="font-mono font-medium text-[#10B981]">Prioritized</span>
        </div>
      </div>

      {/* Top Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-border/80 bg-card/40 p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-muted-foreground">Keyword Opportunities</div>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="text-3xl font-semibold tracking-tight tabular-nums">1,264</span>
                <span className="inline-flex items-center font-mono text-xs font-medium text-[#10B981]">
                  <TrendingUp className="mr-1 h-3.5 w-3.5" />+23.5%
                </span>
              </div>
            </div>
            <span className="font-mono text-xs text-muted-foreground">12-month velocity</span>
          </div>

          <div className="mt-6 flex h-44 items-end gap-2 sm:gap-3">
            {OPPORTUNITY_BARS.map((bar, i) => (
              <div key={bar.label} className="flex flex-1 flex-col items-center gap-2">
                <div className="flex h-36 w-full items-end overflow-hidden rounded-md bg-muted/60 p-1">
                  <motion.div
                    className="w-full rounded-sm bg-[#5E6AD2]"
                    initial={{ height: 0 }}
                    animate={{ height: `${bar.val}%` }}
                    transition={{ duration: 0.5, delay: i * 0.03, ease: [0.16, 1, 0.3, 1] }}
                  />
                </div>
                <span className="font-mono text-[10px] text-muted-foreground">{bar.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card/40 p-6 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Top Content Gaps</span>
              <span className="font-mono text-xs text-[#5E6AD2]">Sorted by ROI</span>
            </div>

            <div className="mt-4 divide-y divide-border/60">
              {GAPS.map((g) => (
                <div key={g.topic} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-foreground">{g.topic}</div>
                    <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
                      <span>{g.volume} searches/mo</span>
                      <span>·</span>
                      <span>{g.difficulty}</span>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-semibold text-[#5E6AD2]">
                    {g.potential} <ArrowUpRight className="h-3 w-3" />
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 border-t border-border/70 pt-4 text-xs text-muted-foreground">
            Closing the top 3 gaps adds an estimated <strong className="text-foreground">+18.4K</strong> monthly visits.
          </div>
        </div>
      </div>

      {/* Bottom Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-border/80 bg-card/40 p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h4 className="text-sm font-semibold">Competitor Visibility Leaderboard</h4>
            <span className="font-mono text-xs text-muted-foreground">Index</span>
          </div>

          <div className="divide-y divide-border/60">
            {COMPETITORS.map((c, idx) => (
              <div key={c.domain} className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs text-muted-foreground">0{idx + 1}</span>
                  <span className="text-xs font-medium text-foreground">{c.domain}</span>
                  {c.active && (
                    <span className="rounded-full bg-[#5E6AD2]/15 px-2 py-0 font-mono text-[10px] font-semibold text-[#5E6AD2]">
                      You
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 font-mono text-xs">
                  <span className="text-[#10B981]">{c.delta}</span>
                  <span className="font-semibold text-foreground tabular-nums">{c.score}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-card/40 p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h4 className="text-sm font-semibold">Head-to-Head Signal Comparison</h4>
            <div className="flex items-center gap-4 font-mono text-[11px]">
              <span className="flex items-center gap-2 text-foreground">
                <span className="h-2 w-2 rounded-full bg-[#5E6AD2]" /> You
              </span>
              <span className="flex items-center gap-2 text-muted-foreground">
                <span className="h-2 w-2 rounded-full bg-muted-foreground/50" /> Top Rival
              </span>
            </div>
          </div>

          <div className="space-y-4">
            {COMPARISON_ROWS.map((row) => (
              <div key={row.metric} className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground">{row.metric}</span>
                  <span className="font-mono text-muted-foreground">
                    <strong className="text-[#5E6AD2]">{row.you}</strong> vs {row.competitor}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <motion.div
                      className="h-full rounded-full bg-[#5E6AD2]"
                      initial={{ width: 0 }}
                      animate={{ width: `${row.you}%` }}
                      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                    />
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <motion.div
                      className="h-full rounded-full bg-muted-foreground/45"
                      initial={{ width: 0 }}
                      animate={{ width: `${row.competitor}%` }}
                      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
