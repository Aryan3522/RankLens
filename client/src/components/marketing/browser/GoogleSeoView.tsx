import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowUpRight, CheckCircle2, TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ScreenData } from "../laptop/screen-data";

const SERIES = [
  { label: "W1", visibility: 52, position: 18.4, clicks: "24.1K" },
  { label: "W2", visibility: 55, position: 17.6, clicks: "26.8K" },
  { label: "W3", visibility: 54, position: 17.9, clicks: "26.2K" },
  { label: "W4", visibility: 59, position: 16.5, clicks: "29.4K" },
  { label: "W5", visibility: 62, position: 15.8, clicks: "31.9K" },
  { label: "W6", visibility: 60, position: 16.1, clicks: "31.1K" },
  { label: "W7", visibility: 66, position: 14.9, clicks: "35.4K" },
  { label: "W8", visibility: 69, position: 14.2, clicks: "38.0K" },
  { label: "W9", visibility: 71, position: 13.7, clicks: "40.6K" },
  { label: "W10", visibility: 74, position: 13.2, clicks: "43.9K" },
  { label: "W11", visibility: 76, position: 12.9, clicks: "46.1K" },
  { label: "W12", visibility: 78, position: 12.6, clicks: "48.2K" },
];

const KEYWORDS = [
  { term: "ai seo visibility platform", position: 2, change: 3, volume: "14.8K", ctr: "8.4%", cited: true },
  { term: "rank tracking software", position: 3, change: 2, volume: "22.1K", ctr: "6.9%", cited: true },
  { term: "llm search optimization tool", position: 4, change: 5, volume: "9.4K", ctr: "5.8%", cited: true },
  { term: "chatgpt brand mention tracker", position: 5, change: 4, volume: "11.2K", ctr: "5.1%", cited: true },
  { term: "core web vitals seo audit", position: 6, change: 1, volume: "18.6K", ctr: "4.4%", cited: false },
  { term: "google search console rank delta", position: 8, change: 3, volume: "7.9K", ctr: "3.7%", cited: false },
];

const VITALS = [
  { metric: "LCP", value: "1.8s", pct: 86 },
  { metric: "INP", value: "84ms", pct: 92 },
  { metric: "CLS", value: "0.02", pct: 96 },
  { metric: "FCP", value: "1.1s", pct: 89 },
];

type MetricKey = "visibility" | "position";

function GoogleSeoChart({
  series,
  metric,
  hoveredIdx,
  onHover,
  compact = false,
}: {
  series: typeof SERIES;
  metric: MetricKey;
  hoveredIdx: number;
  onHover: (idx: number) => void;
  compact?: boolean;
}) {
  const width = 720;
  const height = compact ? 150 : 220;
  const padX = 20;
  const padY = 16;

  const values = series.map((d) => (metric === "visibility" ? d.visibility : d.position));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;

  const points = series.map((d, i) => {
    const x = padX + (i / (series.length - 1)) * (width - padX * 2);
    const val = metric === "visibility" ? d.visibility : d.position;
    const norm = metric === "visibility" ? (val - min) / span : 1 - (val - min) / span;
    const y = height - padY - norm * (height - padY * 2);
    return { x, y, ...d };
  });

  const linePath = points
    .map((p, i) => {
      if (i === 0) return `M ${p.x} ${p.y}`;
      const prev = points[i - 1];
      const cx = (prev.x + p.x) / 2;
      return `C ${cx} ${prev.y}, ${cx} ${p.y}, ${p.x} ${p.y}`;
    })
    .join(" ");

  const areaPath = `${linePath} L ${points[points.length - 1].x} ${height - padY} L ${points[0].x} ${height - padY} Z`;
  const activePt = points[hoveredIdx] ?? points[points.length - 1];
  const strokeColor = metric === "visibility" ? "#5E6AD2" : "#10B981";

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={cn("w-full overflow-visible", compact ? "h-28" : "h-48 sm:h-56")}
      role="img"
      aria-label="Google SEO visibility and average position chart"
    >
      <defs>
        <linearGradient id="rl-clean-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.24" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
        </linearGradient>
      </defs>

      {[0.2, 0.5, 0.8].map((r, i) => {
        const y = padY + r * (height - padY * 2);
        return (
          <line
            key={i}
            x1={padX}
            x2={width - padX}
            y1={y}
            y2={y}
            stroke="currentColor"
            strokeOpacity="0.07"
          />
        );
      })}

      <motion.path
        d={areaPath}
        fill="url(#rl-clean-area)"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4 }}
      />

      <motion.path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth={2}
        strokeLinecap="round"
        initial={{ pathLength: 0.25, opacity: 0.6 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
      />

      <line
        x1={activePt.x}
        x2={activePt.x}
        y1={padY}
        y2={height - padY}
        stroke={strokeColor}
        strokeOpacity="0.35"
        strokeDasharray="3 3"
      />

      {points.map((pt, i) => {
        const active = i === hoveredIdx;
        return (
          <g key={pt.label} onMouseEnter={() => onHover(i)} className="cursor-pointer">
            <rect x={pt.x - 24} y={0} width={48} height={height} fill="transparent" />
            <circle
              cx={pt.x}
              cy={pt.y}
              r={active ? 5 : 2.5}
              fill={strokeColor}
              fillOpacity={active ? 1 : 0.45}
              stroke="hsl(var(--background))"
              strokeWidth={active ? 2 : 0}
            />
            <text
              x={pt.x}
              y={height - 2}
              textAnchor="middle"
              className={cn(
                "fill-current font-mono text-[10px]",
                active ? "opacity-100 font-semibold" : "opacity-45",
              )}
            >
              {pt.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Google SEO dashboard view rendered inside the browser window.
 * Compact mode is calibrated so the entire hero preview fits cleanly without clipping.
 */
export function GoogleSeoView({ data, compact = false }: { data?: ScreenData; compact?: boolean }) {
  const [metric, setMetric] = useState<MetricKey>("visibility");
  const [hoveredIdx, setHoveredIdx] = useState(SERIES.length - 1);

  const score = Math.round(data?.seoScore ?? 78);
  const adjustedSeries = SERIES.map((pt, i) =>
    i === SERIES.length - 1 ? { ...pt, visibility: score } : pt,
  );
  const activePoint = adjustedSeries[hoveredIdx] ?? adjustedSeries[adjustedSeries.length - 1];

  return (
    <div className={cn("mx-auto flex w-full flex-col", compact ? "p-5 gap-4" : "max-w-[1200px] p-6 lg:p-8 gap-8")}>
      {/* Header */}
      <div className={cn("flex flex-wrap items-center justify-between gap-4 border-b border-border/70", compact ? "pb-3" : "pb-6")}>
        <div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Google Search Console</span>
            <span>·</span>
            <span>Last 90 days</span>
          </div>
          <h3 className={cn("mt-1 font-semibold tracking-tight", compact ? "text-lg" : "text-2xl")}>
            Google SEO &amp; Rankings
          </h3>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-border/80 bg-muted/40 p-1">
          <button
            type="button"
            onClick={() => setMetric("visibility")}
            className={cn(
              "rounded-md px-3 py-1 text-xs font-medium transition-colors",
              metric === "visibility" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            Visibility
          </button>
          <button
            type="button"
            onClick={() => setMetric("position")}
            className={cn(
              "rounded-md px-3 py-1 text-xs font-medium transition-colors",
              metric === "position" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            Position
          </button>
        </div>
      </div>

      {/* Hairline-divided KPI strip */}
      <div
        className={cn(
          "grid overflow-hidden rounded-xl border border-border/80 bg-border/60 gap-px",
          compact ? "grid-cols-2" : "grid-cols-2 lg:grid-cols-4",
        )}
      >
        <div className={cn("bg-background", compact ? "p-3" : "p-4 sm:p-5")}>
          <div className="text-xs font-medium text-muted-foreground">Visibility Score</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className={cn("font-semibold tracking-tight tabular-nums", compact ? "text-2xl" : "text-3xl")}>
              {score}
            </span>
            <span className="inline-flex items-center font-mono text-xs font-medium text-[#10B981]">
              <TrendingUp className="mr-1 h-3 w-3" />+12.5%
            </span>
          </div>
        </div>

        <div className={cn("bg-background", compact ? "p-3" : "p-4 sm:p-5")}>
          <div className="text-xs font-medium text-muted-foreground">Average Position</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className={cn("font-semibold tracking-tight tabular-nums", compact ? "text-2xl" : "text-3xl")}>
              12.6
            </span>
            <span className="inline-flex items-center font-mono text-xs font-medium text-[#10B981]">
              <TrendingDown className="mr-1 h-3 w-3" />+3.2
            </span>
          </div>
        </div>

        {!compact && (
          <>
            <div className="bg-background p-4 sm:p-5">
              <div className="text-xs font-medium text-muted-foreground">Organic Clicks</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-3xl font-semibold tracking-tight tabular-nums">48.2K</span>
                <span className="font-mono text-xs font-medium text-[#10B981]">+18.4%</span>
              </div>
            </div>

            <div className="bg-background p-4 sm:p-5">
              <div className="text-xs font-medium text-muted-foreground">Top-3 Keywords</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-3xl font-semibold tracking-tight tabular-nums">24</span>
                <span className="font-mono text-xs font-medium text-[#5E6AD2]">92% indexed</span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Main Chart + Core Web Vitals */}
      <div className={cn("grid gap-6", compact ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-12")}>
        <div className={cn("rounded-xl border border-border/80 bg-card/40", compact ? "p-4" : "p-6 lg:col-span-8")}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-baseline gap-3">
              <span className={cn("font-semibold tabular-nums", compact ? "text-lg" : "text-2xl")}>
                {metric === "visibility" ? `${activePoint.visibility}/100` : `#${activePoint.position}`}
              </span>
              <span className="font-mono text-xs text-muted-foreground">
                {activePoint.label} · {activePoint.clicks} clicks
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              Hover chart <ArrowUpRight className="h-3.5 w-3.5" />
            </span>
          </div>

          <GoogleSeoChart
            series={adjustedSeries}
            metric={metric}
            hoveredIdx={hoveredIdx}
            onHover={setHoveredIdx}
            compact={compact}
          />
        </div>

        {!compact && (
          <div className="flex flex-col justify-between rounded-xl border border-border/80 bg-card/40 p-6 lg:col-span-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Core Web Vitals</span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#10B981]">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Healthy
                </span>
              </div>
              <div className="mt-6 space-y-4">
                {VITALS.map((v) => (
                  <div key={v.metric} className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-muted-foreground">{v.metric}</span>
                      <span className="font-mono font-semibold text-foreground">{v.value}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <motion.div
                        className="h-full rounded-full bg-[#10B981]"
                        initial={{ width: 0 }}
                        animate={{ width: `${v.pct}%` }}
                        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-6 border-t border-border/70 pt-4 text-xs text-muted-foreground">
              142 of 146 canonical URLs indexed cleanly.
            </div>
          </div>
        )}
      </div>

      {/* Top Performing Keywords Table */}
      <div className="rounded-xl border border-border/80 bg-card/40">
        <div className={cn("flex items-center justify-between border-b border-border/70", compact ? "px-4 py-3" : "px-6 py-4")}>
          <h4 className="text-xs font-semibold sm:text-sm">Top Performing Keywords</h4>
          <span className="font-mono text-xs text-muted-foreground">
            {compact ? 3 : KEYWORDS.length} queries
          </span>
        </div>

        <div className={cn("overflow-x-auto", compact ? "px-4" : "px-6")}>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border/60 font-mono text-[11px] text-muted-foreground">
                <th className="py-2 font-medium">Keyword</th>
                <th className="py-2 text-right font-medium">Pos</th>
                <th className="py-2 text-right font-medium">Delta</th>
                {!compact && (
                  <>
                    <th className="hidden py-2 text-right font-medium sm:table-cell">Volume</th>
                    <th className="hidden py-2 text-right font-medium md:table-cell">CTR</th>
                    <th className="py-2 text-right font-medium">AI Cited</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {(compact ? KEYWORDS.slice(0, 3) : KEYWORDS).map((row) => (
                <tr key={row.term} className="transition-colors hover:bg-muted/30">
                  <td className={cn("pr-4 font-medium text-foreground", compact ? "py-2" : "py-3")}>
                    {row.term}
                  </td>
                  <td className={cn("text-right font-mono font-semibold tabular-nums", compact ? "py-2" : "py-3")}>
                    #{row.position}
                  </td>
                  <td className={cn("text-right font-mono font-medium text-[#10B981] tabular-nums", compact ? "py-2" : "py-3")}>
                    +{row.change}
                  </td>
                  {!compact && (
                    <>
                      <td className="hidden py-3 text-right font-mono text-muted-foreground sm:table-cell">
                        {row.volume}
                      </td>
                      <td className="hidden py-3 text-right font-mono text-muted-foreground md:table-cell">
                        {row.ctr}
                      </td>
                      <td className="py-3 text-right">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2 py-1 text-[10px] font-semibold",
                            row.cited
                              ? "bg-[#5E6AD2]/15 text-[#5E6AD2]"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          {row.cited ? "Cited" : "Opportunity"}
                        </span>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
