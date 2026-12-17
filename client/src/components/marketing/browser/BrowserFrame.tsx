import type { ReactNode } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  Bot,
  ChevronRight,
  Globe,
  Lock,
  Search,
  Sparkles,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type BrowserChapterId = "seo" | "ai" | "insights" | "audit";

export type BrowserTab = {
  id: BrowserChapterId;
  num: string;
  label: string;
  url: string;
  summary: string;
};

export const BROWSER_TABS: BrowserTab[] = [
  {
    id: "seo",
    num: "01",
    label: "Google SEO",
    url: "app.ranklens.io/google-seo",
    summary: "Visibility score, average position & keyword trajectories",
  },
  {
    id: "ai",
    num: "02",
    label: "AI Visibility",
    url: "app.ranklens.io/ai-visibility",
    summary: "Answer engine citations across ChatGPT, Claude & Gemini",
  },
  {
    id: "insights",
    num: "03",
    label: "Smart Insights",
    url: "app.ranklens.io/smart-insights",
    summary: "Keyword gaps, topic ROI & competitor benchmarks",
  },
  {
    id: "audit",
    num: "04",
    label: "Technical Audit",
    url: "app.ranklens.io/technical-audit",
    summary: "Lighthouse diagnostics & prioritized action queue",
  },
];

const TAB_ICON = {
  seo: Search,
  ai: Bot,
  insights: Sparkles,
  audit: Wrench,
} as const;

type BrowserFrameProps = {
  activeTab: BrowserChapterId;
  onSelectTab?: (id: BrowserChapterId) => void;
  expanded?: boolean;
  isLive?: boolean;
  scrollProgress?: number;
  children: ReactNode;
  className?: string;
};

/**
 * Minimal, crisp Linear/Arc-inspired browser window shell.
 * Transitions seamlessly from a hero right-column preview into a full-screen
 * interactive product workspace with an integrated sidebar navigation rail.
 */
export function BrowserFrame({
  activeTab,
  onSelectTab,
  expanded = false,
  isLive = false,
  scrollProgress = 0,
  children,
  className,
}: BrowserFrameProps) {
  const current = BROWSER_TABS.find((t) => t.id === activeTab) ?? BROWSER_TABS[0];

  return (
    <div
      className={cn(
        "mkt-browser-shadow relative flex h-full w-full flex-col overflow-hidden bg-background text-foreground transition-colors duration-300",
        expanded ? "rounded-none" : "rounded-xl",
        className,
      )}
    >
      {/* Clean macOS/Arc window chrome */}
      <div className="relative flex h-12 shrink-0 items-center justify-between gap-4 border-b border-border/80 bg-muted/40 px-4">
        {/* Left: traffic lights + compact tabs */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2" aria-hidden>
            <span className="h-3 w-3 rounded-full bg-foreground/15 transition-colors hover:bg-[#FF5F56]" />
            <span className="h-3 w-3 rounded-full bg-foreground/15 transition-colors hover:bg-[#FFBD2E]" />
            <span className="h-3 w-3 rounded-full bg-foreground/15 transition-colors hover:bg-[#27C93F]" />
          </div>

          <div
            className="hidden items-center gap-1 md:flex"
            role="tablist"
            aria-label="Workspace sections"
          >
            {BROWSER_TABS.map((tab) => {
              const active = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectTab?.(tab.id)}
                  className={cn(
                    "relative rounded-md px-3 py-1 text-xs font-medium transition-colors",
                    active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="mkt-browser-tab"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 -z-10 rounded-md border border-border/80 bg-background shadow-sm"
                    />
                  )}
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Center: clean SSL address bar */}
        <div className="flex min-w-0 flex-1 items-center justify-center sm:max-w-sm">
          <div className="flex w-full items-center justify-center gap-2 rounded-md border border-border/70 bg-background/80 px-3 py-1">
            <Lock className="h-3 w-3 shrink-0 text-[#10B981]" />
            <span className="truncate font-mono text-[11px] text-muted-foreground">
              {current.url}
            </span>
          </div>
        </div>

        {/* Right: telemetry indicator */}
        <div className="hidden items-center gap-2 lg:flex">
          <span className="inline-flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-[#10B981]" />
            {isLive ? "Live scan data" : "Interactive preview"}
          </span>
        </div>

        {/* Hairline scroll progress */}
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-transparent">
          <div
            className="h-full bg-[#5E6AD2] transition-[width] duration-150 ease-out"
            style={{ width: `${Math.min(100, Math.max(0, scrollProgress * 100))}%` }}
          />
        </div>
      </div>

      {/* Main app area: integrated sidebar (when full-screen) + scrollable viewport */}
      <div className="flex min-h-0 flex-1">
        {expanded && (
          <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-border/80 bg-muted/20 p-4 lg:flex">
            <div className="space-y-6">
              {/* Active workspace domain */}
              <div className="flex items-center justify-between rounded-lg border border-border/80 bg-background/70 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Globe className="h-4 w-4 shrink-0 text-[#5E6AD2]" />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold">ranklens.app</div>
                    <div className="font-mono text-[10px] text-muted-foreground">Organic + AI Index</div>
                  </div>
                </div>
                <Activity className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
              </div>

              {/* Navigation items */}
              <div className="space-y-1">
                <div className="px-3 pb-2 font-mono text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Workspace Views
                </div>
                {BROWSER_TABS.map((tab) => {
                  const active = tab.id === activeTab;
                  const Icon = TAB_ICON[tab.id];
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => onSelectTab?.(tab.id)}
                      className={cn(
                        "relative flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors",
                        active ? "text-foreground" : "text-muted-foreground hover:bg-muted/40 hover:text-foreground",
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId="mkt-sidebar-pill"
                          transition={{ type: "spring", stiffness: 420, damping: 34 }}
                          className="absolute inset-0 -z-10 rounded-lg border border-border/80 bg-background shadow-sm"
                        />
                      )}
                      <span className="flex items-center gap-2">
                        <Icon className={cn("h-3.5 w-3.5", active ? "text-[#5E6AD2]" : "text-muted-foreground")} />
                        {tab.label}
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground">{tab.num}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active chapter context & scroll hint */}
            <div className="space-y-3 rounded-lg border border-border/70 bg-background/50 p-3">
              <div className="flex items-center justify-between font-mono text-[10px] text-muted-foreground">
                <span>Chapter {current.num} / 04</span>
                <span>{Math.round(scrollProgress * 100)}%</span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">{current.summary}</p>
              <div className="flex items-center gap-1 text-[11px] font-medium text-[#5E6AD2]">
                Scroll to switch views <ChevronRight className="h-3 w-3" />
              </div>
            </div>
          </aside>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-background">
          {children}
        </div>
      </div>
    </div>
  );
}
