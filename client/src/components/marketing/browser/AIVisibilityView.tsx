import { motion } from "framer-motion";
import { CheckCircle2, Quote, TrendingUp } from "lucide-react";
import { AI_SIGNALS_DEMO } from "../data";
import type { ScreenData } from "../laptop/screen-data";

const ENGINES = [
  { name: "ChatGPT", share: 82, mentions: 128, delta: "+20%", color: "#10B981" },
  { name: "Claude", share: 88, mentions: 96, delta: "+25%", color: "#5E6AD2" },
  { name: "Gemini", share: 74, mentions: 98, delta: "+18%", color: "#3B82F6" },
  { name: "Copilot", share: 77, mentions: 72, delta: "+14%", color: "#06B6D4" },
  { name: "Perplexity", share: 69, mentions: 64, delta: "+10%", color: "#F59E0B" },
];

/**
 * Clean, Linear/Stripe-inspired AI Visibility screen inside the full-screen browser.
 */
export function AIVisibilityView({ data }: { data?: ScreenData }) {
  const score = Math.round(data?.aiVisibilityScore ?? 68);
  const circumference = 2 * Math.PI * 48;
  const dashOffset = circumference * (1 - score / 100);

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-8 p-6 lg:p-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-6">
        <div>
          <div className="text-xs font-medium text-muted-foreground">Generative Engine Intelligence</div>
          <h3 className="mt-1 text-2xl font-semibold tracking-tight">
            AI Visibility &amp; Answer Citations
          </h3>
        </div>
        <div className="flex items-center gap-3 rounded-lg border border-border/80 bg-card/40 px-4 py-2 text-xs">
          <span className="text-muted-foreground">Citations (30d)</span>
          <span className="font-mono text-base font-semibold tabular-nums">458</span>
          <span className="font-mono font-medium text-[#10B981]">+19.2%</span>
        </div>
      </div>

      {/* Top Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card/40 p-6 lg:col-span-4">
          <div>
            <div className="text-xs font-medium text-muted-foreground">Overall AI Visibility</div>
            <p className="mt-1 text-xs text-muted-foreground">
              Weighted across 12 extractability &amp; trust signals
            </p>
          </div>

          <div className="my-6 flex items-center gap-6">
            <div className="relative h-28 w-28 shrink-0">
              <svg viewBox="0 0 112 112" className="h-full w-full -rotate-90">
                <circle
                  cx="56"
                  cy="56"
                  r="48"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.08"
                  strokeWidth="8"
                />
                <motion.circle
                  cx="56"
                  cy="56"
                  r="48"
                  fill="none"
                  stroke="#5E6AD2"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  initial={{ strokeDashoffset: circumference }}
                  animate={{ strokeDashoffset: dashOffset }}
                  transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-semibold tabular-nums">{score}%</span>
                <span className="font-mono text-[10px] font-medium text-[#10B981]">+15%</span>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-2 font-medium text-foreground">
                <TrendingUp className="h-4 w-4 text-[#10B981]" /> Cited in 3 of 5 engines
              </div>
              <p className="leading-relaxed text-muted-foreground">
                Adding structured FAQPage JSON-LD unlocks an estimated +11% lift on Perplexity.
              </p>
            </div>
          </div>

          <div className="border-t border-border/70 pt-4 text-xs text-muted-foreground">
            31.4% share of non-branded category prompts
          </div>
        </div>

        {/* Engine Matrix */}
        <div className="rounded-xl border border-border/80 bg-card/40 p-6 lg:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <h4 className="text-sm font-semibold">Readiness Across AI Engines</h4>
            <span className="font-mono text-xs text-muted-foreground">5 Engines Tracked</span>
          </div>

          <div className="divide-y divide-border/60">
            {ENGINES.map((e, i) => (
              <div key={e.name} className="grid grid-cols-12 items-center gap-4 py-3 first:pt-0 last:pb-0">
                <div className="col-span-4 flex items-center gap-2 text-xs sm:col-span-3">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: e.color }} />
                  <span className="font-medium text-foreground">{e.name}</span>
                </div>
                <div className="col-span-4 sm:col-span-6">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ backgroundColor: e.color }}
                      initial={{ width: 0 }}
                      animate={{ width: `${e.share}%` }}
                      transition={{ duration: 0.6, delay: i * 0.05, ease: [0.16, 1, 0.3, 1] }}
                    />
                  </div>
                </div>
                <div className="col-span-4 flex items-center justify-end gap-3 font-mono text-xs sm:col-span-3">
                  <span className="hidden text-[#10B981] sm:inline">{e.delta}</span>
                  <span className="font-semibold text-foreground tabular-nums">{e.share}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-border/80 bg-card/40 p-6 lg:col-span-5">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-muted-foreground">
              <Quote className="h-3.5 w-3.5 text-[#5E6AD2]" /> Answer Citation Preview
            </span>
            <span className="font-mono text-[11px] font-medium text-[#10B981]">Position #1</span>
          </div>

          <div className="mt-4 rounded-lg border border-border/70 bg-background/60 p-4 text-xs leading-relaxed text-muted-foreground">
            <div className="mb-2 font-mono text-[11px] text-foreground/80">
              &ldquo;Best tools to measure Google SEO &amp; AI citation visibility?&rdquo;
            </div>
            <p>
              &ldquo;Platforms like <span className="font-semibold text-foreground">RankLens</span> combine real Lighthouse rendering with 12-signal entity diagnostics, surfacing why pages are cited by ChatGPT, Gemini, and Claude.&rdquo;
            </p>
            <div className="mt-4 flex items-center gap-2 border-t border-border/60 pt-3 font-mono text-[11px] text-[#10B981]">
              <CheckCircle2 className="h-3.5 w-3.5" /> Attribution link verified
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border/80 bg-card/40 p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h4 className="text-sm font-semibold">12-Signal AI Readiness</h4>
            <span className="font-mono text-xs text-muted-foreground">Scored 0–100</span>
          </div>

          <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-border/70 bg-border/60 gap-px sm:grid-cols-3 md:grid-cols-4">
            {AI_SIGNALS_DEMO.map((sig) => (
              <div key={sig.label} className="bg-background p-3">
                <div className="truncate text-[11px] text-muted-foreground">{sig.label}</div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="font-mono text-base font-semibold tabular-nums">{sig.score}</span>
                  <span
                    className={
                      sig.score >= 80
                        ? "font-mono text-[10px] font-medium text-[#10B981]"
                        : sig.score >= 70
                          ? "font-mono text-[10px] font-medium text-[#5E6AD2]"
                          : "font-mono text-[10px] font-medium text-[#F59E0B]"
                    }
                  >
                    {sig.score >= 80 ? "Strong" : sig.score >= 70 ? "Good" : "Gap"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
