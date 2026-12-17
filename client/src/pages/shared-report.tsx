import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Globe, Brain, Activity, Sparkles, ArrowRight, CheckCircle, AlertTriangle, Copy, Check } from "lucide-react";
import { customFetch } from "@/api/custom-fetch";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { GlowCard } from "@/components/ui/glow-card";
import { toast } from "sonner";

export default function SharedReport({ token }: { token: string }) {
  const [data, setData] = useState<{
    token: string;
    url: string;
    title: string | null;
    payload: any;
    createdAt: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copiedLlms, setCopiedLlms] = useState(false);

  useEffect(() => {
    setLoading(true);
    customFetch<any>(`/api/shared/${token}`)
      .then((res) => setData(res))
      .catch((err) => setError(err?.message || "Shared report not found"))
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1100px] px-4 py-12 space-y-6">
        <Skeleton className="h-12 w-72 rounded-xl" />
        <div className="grid md:grid-cols-2 gap-4">
          <Skeleton className="h-44 rounded-xl" />
          <Skeleton className="h-44 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-[700px] px-4 py-20 text-center space-y-4">
        <h1 className="text-2xl font-black text-foreground">Shared report unavailable</h1>
        <p className="text-sm text-muted-foreground">{error || "This link may have expired or been removed."}</p>
        <Link href="/">
          <Button className="gap-2">Analyze a site on RankLens <ArrowRight className="w-4 h-4" /></Button>
        </Link>
      </div>
    );
  }

  const report = data.payload || {};
  const seoScore = report.seoScore ?? 0;
  const aiScore = report.aiVisibilityScore ?? 0;
  const issues = Array.isArray(report.issues) ? report.issues : [];
  const actionPlan = Array.isArray(report.actionPlan) ? report.actionPlan : [];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-[1100px] px-4 py-8 sm:py-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <Badge variant="outline" className="border-cyan-500/30 bg-cyan-500/10 text-cyan-400 text-[10px]">
                Public RankLens Audit
              </Badge>
              <span className="text-xs text-muted-foreground font-mono">
                {new Date(data.createdAt).toLocaleDateString()}
              </span>
            </div>
            <h1 className="text-xl sm:text-3xl font-black tracking-tight break-all">{data.url}</h1>
          </div>
          <Link href="/">
            <Button className="gap-2 shrink-0">
              Audit your own site <ArrowRight className="w-4 h-4" />
            </Button>
          </Link>
        </div>

        {report.summary?.headline && (
          <GlowCard className="p-5 sm:p-6" glowColor="rgba(6,182,212,0.1)">
            <p className="text-sm sm:text-base font-medium leading-relaxed">{report.summary.headline}</p>
          </GlowCard>
        )}

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <GlowCard className="p-5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground uppercase font-bold mb-2">
              <Activity className="w-4 h-4 text-emerald-400" /> SEO Score
            </div>
            <p className="text-4xl font-black text-emerald-400 tabular-nums">{seoScore}/100</p>
          </GlowCard>
          <GlowCard className="p-5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground uppercase font-bold mb-2">
              <Brain className="w-4 h-4 text-purple-400" /> AI Visibility
            </div>
            <p className="text-4xl font-black text-purple-400 tabular-nums">{aiScore}/100</p>
          </GlowCard>
          <GlowCard className="p-5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground uppercase font-bold mb-2">
              <Globe className="w-4 h-4 text-cyan-400" /> Performance
            </div>
            <p className="text-4xl font-black text-cyan-400 tabular-nums">
              {report.performanceScore != null ? `${report.performanceScore}/100` : "—"}
            </p>
          </GlowCard>
          <GlowCard className="p-5">
            <div className="flex items-center gap-2 text-xs text-muted-foreground uppercase font-bold mb-2">
              <Sparkles className="w-4 h-4 text-amber-400" /> Core Web Vitals
            </div>
            <p className="text-sm font-mono text-foreground">LCP: {report.lcp || "N/A"}</p>
            <p className="text-sm font-mono text-muted-foreground">CLS: {report.cls || "N/A"}</p>
          </GlowCard>
        </div>

        {actionPlan.length > 0 && (
          <GlowCard className="p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-bold">Priority Action Plan</h2>
            <div className="space-y-3">
              {actionPlan.slice(0, 6).map((item: any, idx: number) => (
                <div key={idx} className="rounded-xl border border-border/60 bg-background/40 p-4">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-semibold text-sm">{item.title}</span>
                    <Badge variant="outline" className="text-[10px] uppercase">{item.priority}</Badge>
                  </div>
                  {Array.isArray(item.steps) && item.steps.length > 0 && (
                    <p className="text-xs text-muted-foreground">{item.steps[0]}</p>
                  )}
                </div>
              ))}
            </div>
          </GlowCard>
        )}

        {issues.length > 0 && (
          <GlowCard className="p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-bold">Key Findings ({issues.length})</h2>
            <div className="grid md:grid-cols-2 gap-3">
              {issues.slice(0, 8).map((issue: any, idx: number) => (
                <div key={idx} className="rounded-xl border border-border/60 bg-background/40 p-4 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    {issue.severity === "critical" ? (
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    ) : (
                      <CheckCircle className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                    <span>{issue.title}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">{issue.description}</p>
                </div>
              ))}
            </div>
          </GlowCard>
        )}

        {report.aiAssets?.llmsTxt && (
          <GlowCard className="p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold">Generated llms.txt Preview</h2>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(report.aiAssets.llmsTxt);
                  setCopiedLlms(true);
                  toast.success("llms.txt copied");
                  setTimeout(() => setCopiedLlms(false), 1800);
                }}
                className="gap-1.5"
              >
                {copiedLlms ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLlms ? "Copied" : "Copy"}
              </Button>
            </div>
            <pre className="max-h-56 overflow-auto rounded-xl border border-border/60 bg-black/40 p-4 font-mono text-xs whitespace-pre-wrap">
              {report.aiAssets.llmsTxt}
            </pre>
          </GlowCard>
        )}
      </div>
    </div>
  );
}
