import { motion } from "framer-motion";
import { ArrowRight, CheckCircle2, Search } from "lucide-react";
import { fadeUp } from "@/lib/motion";
import { TRUST_INDICATORS } from "../data";
import { useAnalyze } from "../useAnalyze";

/** Clean, centered Linear/Stripe closing call-to-action. */
export function FinalCTASection() {
  const { url, setUrl, analyze, isPending } = useAnalyze();

  return (
    <section className="border-t border-border/70 py-24 lg:py-32">
      <div className="mx-auto max-w-[1280px] px-6 sm:px-8 lg:px-12">
        <motion.div
          variants={fadeUp()}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true }}
          className="mkt-card rounded-2xl p-8 text-center sm:p-12 lg:p-16"
        >
          <span className="font-mono text-xs font-medium text-[#5E6AD2]">Get started</span>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">
            See how search &amp; AI engines read your site
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-muted-foreground">
            Run a full technical SEO and 12-signal AI visibility audit in seconds — free and private.
          </p>

          <div className="mx-auto mt-8 flex max-w-lg flex-col gap-3 sm:flex-row">
            <div className="flex flex-1 items-center gap-3 rounded-xl border border-border bg-background px-4 focus-within:border-[#5E6AD2]">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && analyze()}
                placeholder="https://yourwebsite.com"
                className="w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground/60"
                aria-label="URL to analyze"
              />
            </div>
            <button
              type="button"
              onClick={() => analyze()}
              disabled={isPending}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-foreground px-6 py-3 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {isPending ? (
                "Starting…"
              ) : (
                <>
                  Analyze site <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-6 text-xs text-muted-foreground">
            {TRUST_INDICATORS.map((item) => (
              <span key={item} className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                {item}
              </span>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}
