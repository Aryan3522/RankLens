import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Clock, Crown } from "lucide-react";
import { formatResetCountdown } from "@/lib/browser-quota";
import { getCurrentUserFromToken, hasUnlimitedPlanAccess } from "@/api/auth";

/**
 * Live countdown dialog shown when a user hits the 1-analysis-per-24h limit
 * (or a shorter rate limit). Prompts Free/guest users to wait for the 24h reset
 * or upgrade to Pro.
 */
export function RateLimitDialog({
  open,
  seconds,
  onOpenChange,
}: {
  open: boolean;
  seconds: number;
  onOpenChange: (open: boolean) => void;
}) {
  const [remaining, setRemaining] = useState(seconds);

  useEffect(() => {
    if (!open) return;
    setRemaining(seconds);
    const id = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          clearInterval(id);
          return 0;
        }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [open, seconds]);

  const unlimitedAccess = hasUnlimitedPlanAccess(getCurrentUserFromToken());
  const isDaily = seconds > 120 && !unlimitedAccess;
  const totalWindow = isDaily ? 24 * 60 * 60 : Math.max(1, seconds);
  const pct = Math.min(100, Math.max(0, ((totalWindow - remaining) / totalWindow) * 100));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card/95 backdrop-blur-xl border-amber-500/30">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-amber-400">
            <Clock className="w-5 h-5" />
            {isDaily ? "Daily analysis limit reached (1 / 1 used)" : "Slow down a moment"}
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            {isDaily
              ? "Free accounts and guest visitors are limited to 1 website analysis every 24 hours. Wait for your counter to reset or upgrade to Pro for unlimited analyses."
              : "To keep RankLens fast for everyone, please wait a moment before starting another analysis."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center justify-center py-6 gap-4">
          <div className="text-4xl sm:text-5xl font-black tabular-nums text-amber-400">
            {remaining > 0 ? formatResetCountdown(remaining) : "Ready"}
          </div>
          <p className="text-xs uppercase tracking-widest text-muted-foreground font-bold">
            {remaining > 0 ? "until 24-hour counter resets" : "ready — you can analyze again"}
          </p>
          <div className="w-full h-2 bg-black/40 rounded-full overflow-hidden border border-white/5">
            <div
              className="h-full bg-amber-400 rounded-full transition-all duration-1000 ease-linear"
              style={{ width: `${pct}%` }}
            />
          </div>

          {isDaily && (
            <div className="mt-2 flex w-full flex-col gap-2 sm:flex-row">
              <Link href="/pricing" className="flex-1" onClick={() => onOpenChange(false)}>
                <Button className="w-full gap-2 font-bold">
                  <Crown className="h-4 w-4" /> Upgrade to Pro
                </Button>
              </Link>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Close
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
