import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import { ArrowRight, Check, Search } from "lucide-react";
import { useLatestAnalysis } from "@/hooks/useLatestAnalysis";
import { cn } from "@/lib/utils";
import { useAnalyze } from "./useAnalyze";
import { BROWSER_TABS, BrowserFrame, type BrowserChapterId } from "./browser/BrowserFrame";
import { GoogleSeoView } from "./browser/GoogleSeoView";
import { AIVisibilityView } from "./browser/AIVisibilityView";
import { SmartInsightsView } from "./browser/SmartInsightsView";
import { CoreAuditView } from "./browser/CoreAuditView";
import type { ScreenData } from "./laptop/screen-data";

const HERO_METRICS = [
  { value: "12 Signals", label: "AI & Search extractability checks" },
  { value: "6 Engines", label: "Google, ChatGPT, Claude, Gemini, Perplexity, Copilot" },
  { value: "< 10s", label: "Real browser render + Lighthouse audit" },
  { value: "100% Free", label: "Core analysis stored privately in your browser" },
];

const CHAPTER_SCROLL_TARGET: Record<BrowserChapterId, number> = {
  seo: 0.36,
  ai: 0.56,
  insights: 0.76,
  audit: 0.93,
};

function useMinWidth(px: number): boolean {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${px}px)`);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [px]);
  return match;
}

function HeroUrlBar() {
  const { url, setUrl, analyze, isPending } = useAnalyze();

  return (
    <div className="mt-8 w-full">
      <div className="flex items-center gap-2 rounded-xl border border-border bg-card/80 p-2 shadow-sm transition-colors focus-within:border-[#5E6AD2]">
        <Search className="ml-2 h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && analyze()}
          placeholder="Enter your website or page URL"
          aria-label="URL to analyze"
          className="min-w-0 flex-1 bg-transparent py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground/60"
        />
        <button
          type="button"
          onClick={() => analyze()}
          disabled={isPending}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-foreground px-4 py-2 text-xs font-semibold text-background transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60 sm:text-sm"
        >
          {isPending ? (
            "Starting…"
          ) : (
            <>
              Analyze <ArrowRight className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-2">
          <Check className="h-3.5 w-3.5 text-[#10B981]" /> No sign-up required
        </span>
        <span className="inline-flex items-center gap-2">
          <Check className="h-3.5 w-3.5 text-[#10B981]" /> Full SEO + AI visibility score
        </span>
      </div>
    </div>
  );
}

function HeroCopy() {
  return (
    <div className="w-full">
      <div className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground">
        <span className="h-2 w-2 rounded-full bg-[#10B981]" />
        SEO &amp; AI Visibility Platform
      </div>

      <h1 className="mt-6 text-4xl font-semibold leading-[1.06] tracking-tight text-foreground sm:text-5xl xl:text-[3.5rem]">
        Rank higher on Google. Get cited by AI.
      </h1>

      <p className="mt-5 text-base leading-relaxed text-muted-foreground lg:text-lg">
        Audit technical SEO, Core Web Vitals, keyword rankings, and brand citations across Google, ChatGPT, Claude, Gemini, and Perplexity in one unified workspace.
      </p>

      <HeroUrlBar />
    </div>
  );
}

function ChapterViewport({
  chapter,
  screenData,
  compact,
}: {
  chapter: BrowserChapterId;
  screenData: ScreenData;
  compact: boolean;
}) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={`${chapter}-${compact ? "compact" : "full"}`}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="w-full"
      >
        {chapter === "seo" && <GoogleSeoView data={screenData} compact={compact} />}
        {chapter === "ai" && <AIVisibilityView data={screenData} />}
        {chapter === "insights" && <SmartInsightsView />}
        {chapter === "audit" && <CoreAuditView />}
      </motion.div>
    </AnimatePresence>
  );
}

type SlotBox = {
  left: number;
  top: number;
  width: number;
  height: number;
  vw: number;
  vh: number;
};

/**
 * Desktop (≥1024px) mathematically aligned Hero -> Full-Screen Browser stage.
 * Uses a real CSS Grid slot inside the shared 1280px container so the browser
 * window's resting rect matches the page's exact right edge at every width.
 */
function DesktopBrowserStage({ screenData, isLive }: { screenData: ScreenData; isLive: boolean }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);

  const bounds = useRef({ start: 0, end: 1 });
  const prefersReduced = useReducedMotion();
  const { scrollY } = useScroll();

  const [slot, setSlot] = useState<SlotBox>({
    left: 640,
    top: 120,
    width: 620,
    height: 520,
    vw: 1440,
    vh: 900,
  });
  const [progress, setProgress] = useState(0);
  const [chapter, setChapter] = useState<BrowserChapterId>("seo");
  const [expanded, setExpanded] = useState(false);

  useLayoutEffect(() => {
    const measure = () => {
      const stage = stageRef.current;
      const frame = frameRef.current;
      const slotEl = slotRef.current;
      if (stage) {
        bounds.current = {
          start: stage.offsetTop,
          end: Math.max(stage.offsetTop + 1, stage.offsetTop + stage.offsetHeight - window.innerHeight),
        };
      }
      if (frame && slotEl) {
        const fr = frame.getBoundingClientRect();
        const sr = slotEl.getBoundingClientRect();
        setSlot({
          left: Math.round(sr.left - fr.left),
          top: Math.round(sr.top - fr.top),
          width: Math.round(sr.width),
          height: Math.round(sr.height),
          vw: Math.round(fr.width),
          vh: Math.round(fr.height),
        });
      }
    };

    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro && frameRef.current) ro.observe(frameRef.current);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const normProgress = useTransform(scrollY, (v) => {
    const { start, end } = bounds.current;
    return end > start ? Math.min(1, Math.max(0, (v - start) / (end - start))) : 0;
  });

  useMotionValueEvent(normProgress, "change", (p) => {
    setProgress(p);
    setExpanded(p >= 0.22);

    const next: BrowserChapterId =
      p < 0.47 ? "seo" : p < 0.67 ? "ai" : p < 0.85 ? "insights" : "audit";
    if (next !== chapter) setChapter(next);
  });

  const heroOpacity = useTransform(normProgress, [0.04, 0.18], [1, 0]);
  const heroY = useTransform(normProgress, [0.04, 0.18], [0, -24]);

  const browserLeft = useTransform(
    normProgress,
    [0.08, 0.28],
    prefersReduced ? [0, 0] : [slot.left, 0],
  );
  const browserTop = useTransform(
    normProgress,
    [0.08, 0.28],
    prefersReduced ? [64, 64] : [slot.top, 64],
  );
  const browserWidth = useTransform(
    normProgress,
    [0.08, 0.28],
    prefersReduced ? [slot.vw, slot.vw] : [slot.width, slot.vw],
  );
  const browserHeight = useTransform(
    normProgress,
    [0.08, 0.28],
    prefersReduced ? [slot.vh - 64, slot.vh - 64] : [slot.height, slot.vh - 64],
  );
  const browserRadius = useTransform(normProgress, [0.08, 0.28], [12, 0]);

  const jumpToChapter = (id: BrowserChapterId) => {
    const target = CHAPTER_SCROLL_TARGET[id];
    const { start, end } = bounds.current;
    const y = start + target * (end - start);
    window.scrollTo({ top: y, behavior: "smooth" });
  };

  return (
    <section id="product" ref={stageRef} className="relative" style={{ height: "440vh" }}>
      <div ref={frameRef} className="sticky top-0 h-screen w-full overflow-hidden">
        {/* Hero Grid Layer — mathematically locked to global 1280px container */}
        <motion.div
          style={{ opacity: heroOpacity, y: heroY }}
          className={cn(
            "mx-auto flex h-full w-full max-w-[1280px] flex-col justify-between px-6 pb-8 pt-24 sm:px-8 lg:px-12",
            expanded && "pointer-events-none",
          )}
        >
          <div className="grid flex-1 grid-cols-12 items-center gap-10">
            <div className="col-span-5">
              <HeroCopy />
            </div>
            {/* Exact visual slot measured for the resting Browser Window */}
            <div ref={slotRef} className="col-span-7 h-[clamp(460px,58vh,540px)] w-full" aria-hidden />
          </div>

          {/* Semrush/Ahrefs-inspired docked authority strip using semantic <dl> */}
          <dl className="m-0 grid grid-cols-4 gap-6 border-t border-border/70 pt-6">
            {HERO_METRICS.map((m) => (
              <div key={m.value}>
                <dd className="m-0 text-lg font-semibold tracking-tight text-foreground">{m.value}</dd>
                <dt className="mt-1 text-xs text-muted-foreground">{m.label}</dt>
              </div>
            ))}
          </dl>
        </motion.div>

        {/* Browser window: starts flush inside slotRef, expands seamlessly to 100% viewport */}
        <motion.div
          style={{
            left: browserLeft,
            top: browserTop,
            width: browserWidth,
            height: browserHeight,
            borderRadius: browserRadius,
          }}
          className="absolute z-20 overflow-hidden"
        >
          <BrowserFrame
            activeTab={chapter}
            onSelectTab={jumpToChapter}
            expanded={expanded}
            isLive={isLive}
            scrollProgress={progress}
          >
            <ChapterViewport chapter={chapter} screenData={screenData} compact={!expanded} />
          </BrowserFrame>
        </motion.div>
      </div>
    </section>
  );
}

/**
 * Mobile / Tablet (<1024px) layout.
 */
function MobileBrowserStage({ screenData, isLive }: { screenData: ScreenData; isLive: boolean }) {
  const [tab, setTab] = useState<BrowserChapterId>("seo");

  return (
    <section id="product" className="px-6 pb-16 pt-28 sm:px-8">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-12">
        <HeroCopy />

        <dl className="m-0 grid grid-cols-2 gap-4 border-y border-border/70 py-6 sm:grid-cols-4">
          {HERO_METRICS.map((m) => (
            <div key={m.value}>
              <dd className="m-0 text-base font-semibold tracking-tight text-foreground">{m.value}</dd>
              <dt className="mt-1 text-xs text-muted-foreground">{m.label}</dt>
            </div>
          ))}
        </dl>

        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {BROWSER_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  tab === t.id
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card/50 text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="min-h-[460px]">
            <BrowserFrame activeTab={tab} onSelectTab={setTab} isLive={isLive}>
              <ChapterViewport chapter={tab} screenData={screenData} compact={false} />
            </BrowserFrame>
          </div>
        </div>
      </div>
    </section>
  );
}

export function BrowserShowcaseStage() {
  const isDesktop = useMinWidth(1024);
  const { data: latest } = useLatestAnalysis();
  const isLive = Boolean(latest?.seoScore || latest?.aiVisibilityScore);
  const screenData: ScreenData = {
    seoScore: latest?.seoScore ?? undefined,
    aiVisibilityScore: latest?.aiVisibilityScore ?? undefined,
  };

  return isDesktop ? (
    <DesktopBrowserStage screenData={screenData} isLive={isLive} />
  ) : (
    <MobileBrowserStage screenData={screenData} isLive={isLive} />
  );
}
