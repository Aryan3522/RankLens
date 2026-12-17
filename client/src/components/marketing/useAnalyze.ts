import { useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { useAnalysisQuota, useCreateAnalysis } from "@/api";
import { getCurrentUserFromToken, hasUnlimitedPlanAccess } from "@/api/auth";
import { formatResetCountdown } from "@/lib/browser-quota";
import { normalizeUrl } from "@/lib/utils";

/**
 * Encapsulates the homepage's analyzer submission so the hero and the final
 * CTA can share it. Enforces the 1-analysis-per-24h quota check upfront when
 * known and routes cleanly to `/analyses/:id`.
 */
export function useAnalyze() {
  const [url, setUrl] = useState("");
  const createAnalysis = useCreateAnalysis();
  const { data: quota } = useAnalysisQuota();
  const [, navigate] = useLocation();

  const analyze = (raw?: string) => {
    const unlimitedAccess = hasUnlimitedPlanAccess(getCurrentUserFromToken());
    if (!unlimitedAccess && quota && quota.limit !== null && quota.remaining === 0) {
      toast.error("Daily analysis limit reached (1 / 24h)", {
        description: `Resets in ${formatResetCountdown(quota.retryAfterSeconds)}. Upgrade to Pro for unlimited analyses.`,
        action: {
          label: "Upgrade",
          onClick: () => navigate("/pricing"),
        },
      });
      return;
    }

    const normalized = normalizeUrl(raw ?? url);
    if (!normalized) {
      toast.error("Enter a URL", {
        description: "Paste a website, landing page, or blog URL to analyze.",
      });
      return;
    }
    createAnalysis.mutate(
      { data: { url: normalized, type: "website", projectId: null } },
      {
        onSuccess: (data: any) => {
          toast.info("Analysis started", {
            description: "Crawling your page and scoring AI visibility…",
          });
          if (data?.id) navigate(`/analyses/${data.id}`);
        },
        onError: (err: any) =>
          toast.error("Couldn't start analysis", {
            description: err?.data?.error || "Please try again in a moment.",
          }),
      },
    );
  };

  return {
    url,
    setUrl,
    analyze,
    isPending: createAnalysis.isPending,
    quota,
  } as const;
}
