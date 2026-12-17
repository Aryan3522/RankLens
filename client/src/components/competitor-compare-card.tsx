import { Swords, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { GlowCard } from "@/components/ui/glow-card";

export function CompetitorCompareCard({
  primary,
  competitor,
}: {
  primary: any;
  competitor: any;
}) {
  const rows: Array<{
    label: string;
    a: string | number;
    b: string | number;
    winner: "a" | "b" | "tie";
  }> = [
    {
      label: "SEO Score",
      a: primary.seoScore ?? 0,
      b: competitor.seoScore ?? 0,
      winner:
        (primary.seoScore ?? 0) > (competitor.seoScore ?? 0)
          ? "a"
          : (competitor.seoScore ?? 0) > (primary.seoScore ?? 0)
            ? "b"
            : "tie",
    },
    {
      label: "AI Visibility",
      a: primary.aiVisibilityScore ?? 0,
      b: competitor.aiVisibilityScore ?? 0,
      winner:
        (primary.aiVisibilityScore ?? 0) > (competitor.aiVisibilityScore ?? 0)
          ? "a"
          : (competitor.aiVisibilityScore ?? 0) > (primary.aiVisibilityScore ?? 0)
            ? "b"
            : "tie",
    },
    {
      label: "Performance",
      a: primary.performanceScore ?? "—",
      b: competitor.performanceScore ?? "—",
      winner:
        (primary.performanceScore ?? 0) > (competitor.performanceScore ?? 0)
          ? "a"
          : (competitor.performanceScore ?? 0) > (primary.performanceScore ?? 0)
            ? "b"
            : "tie",
    },
    {
      label: "Word Count",
      a: primary.wordCount ?? 0,
      b: competitor.wordCount ?? 0,
      winner:
        (primary.wordCount ?? 0) > (competitor.wordCount ?? 0)
          ? "a"
          : (competitor.wordCount ?? 0) > (primary.wordCount ?? 0)
            ? "b"
            : "tie",
    },
    {
      label: "Schema Types",
      a: primary.aiAssets?.detectedSchemaTypes?.length ?? 0,
      b: competitor.aiAssets?.detectedSchemaTypes?.length ?? 0,
      winner:
        (primary.aiAssets?.detectedSchemaTypes?.length ?? 0) >
        (competitor.aiAssets?.detectedSchemaTypes?.length ?? 0)
          ? "a"
          : (competitor.aiAssets?.detectedSchemaTypes?.length ?? 0) >
              (primary.aiAssets?.detectedSchemaTypes?.length ?? 0)
            ? "b"
            : "tie",
    },
    {
      label: "LCP",
      a: primary.lcp || "N/A",
      b: competitor.lcp || "N/A",
      winner: "tie",
    },
  ];

  return (
    <GlowCard className="p-5 sm:p-6 space-y-4" glowColor="rgba(6,182,212,0.12)">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Swords className="w-4 h-4 text-cyan-400" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-foreground">
            Side-by-Side Comparison
          </h3>
        </div>
        <Badge variant="outline" className="text-[10px] border-cyan-500/30 text-cyan-400">
          Live Benchmark
        </Badge>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-border/60 text-left text-muted-foreground">
              <th className="py-2 pr-4 font-semibold">Metric</th>
              <th className="py-2 px-4 font-semibold text-cyan-400 truncate max-w-[180px]" title={primary.url}>
                Your Page
              </th>
              <th className="py-2 pl-4 font-semibold text-purple-400 truncate max-w-[180px]" title={competitor.url}>
                Competitor
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/40">
            {rows.map((r) => (
              <tr key={r.label}>
                <td className="py-2.5 pr-4 font-medium text-muted-foreground">{r.label}</td>
                <td className={`py-2.5 px-4 font-mono font-semibold ${r.winner === "a" ? "text-emerald-400" : "text-foreground"}`}>
                  <span className="inline-flex items-center gap-1.5">
                    {r.a}
                    {r.winner === "a" && <Trophy className="w-3 h-3 text-emerald-400" />}
                  </span>
                </td>
                <td className={`py-2.5 pl-4 font-mono font-semibold ${r.winner === "b" ? "text-amber-400" : "text-foreground"}`}>
                  <span className="inline-flex items-center gap-1.5">
                    {r.b}
                    {r.winner === "b" && <Trophy className="w-3 h-3 text-amber-400" />}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </GlowCard>
  );
}
