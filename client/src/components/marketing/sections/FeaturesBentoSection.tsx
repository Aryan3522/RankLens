import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { fadeUp, staggerContainer } from "@/lib/motion";
import { FEATURES } from "../data";

const FEATURE_HEADINGS: Record<string, string> = {
  "AI Visibility Score": "AI Visibility Scoring Engine",
  "Deep SEO Audit": "Deep Technical SEO Audit",
  "E-E-A-T Signals": "Author & E-E-A-T Signals",
  "Citation Readiness": "AI Answer Citation Readiness",
  "Entity Coverage": "Entity & Topic Coverage",
  "Core Web Vitals": "Core Web Vitals Telemetry",
};

/**
 * Linear / Vercel-style asymmetric hairline bento grid with crisp micro-UI
 * previews inside key cells.
 */
export function FeaturesBentoSection() {
  return (
    <section id="capabilities" className="cv-auto border-t border-border/70 py-24 lg:py-32">
      <div className="mx-auto max-w-[1280px] px-6 sm:px-8 lg:px-12">
        <div className="mb-14 max-w-2xl">
          <span className="font-mono text-xs font-medium text-[#5E6AD2]">Capabilities</span>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">
            Everything a modern SEO and AI audit needs
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            Replace guesswork and fragmented spreadsheets with transparent, verifiable diagnostics mapped directly to page signals, structured data, and Core Web Vitals.
          </p>
        </div>

        <motion.div
          variants={staggerContainer(0.05)}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, margin: "-10%" }}
          className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-border/80 bg-border/60 sm:grid-cols-2 lg:grid-cols-3"
        >
          {FEATURES.map((f, idx) => (
            <motion.div
              key={f.title}
              variants={fadeUp(0, 16)}
              className={cn(
                "group flex flex-col justify-between bg-background p-6 transition-colors hover:bg-muted/20 sm:p-8",
                f.span === "wide" && "sm:col-span-2",
                f.span === "tall" && "lg:row-span-2",
              )}
            >
              <div>
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-border/80 bg-card/60 text-[#5E6AD2]">
                  <f.icon className="h-4 w-4" />
                </div>
                <h3 className="mt-6 text-lg font-semibold tracking-tight text-foreground">
                  {FEATURE_HEADINGS[f.title] ?? f.title}
                </h3>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">{f.desc}</p>
              </div>

              {idx === 0 && (
                <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { name: "ChatGPT", score: "82%" },
                    { name: "Claude", score: "88%" },
                    { name: "Gemini", score: "74%" },
                    { name: "Perplexity", score: "69%" },
                  ].map((e) => (
                    <div
                      key={e.name}
                      className="rounded-lg border border-border/80 bg-card/50 px-3 py-2 text-xs"
                    >
                      <div className="text-muted-foreground">{e.name}</div>
                      <div className="mt-1 font-mono text-sm font-semibold text-foreground">{e.score}</div>
                    </div>
                  ))}
                </div>
              )}

              {f.span === "tall" && (
                <div className="mt-8 rounded-xl border border-border/80 bg-card/40 p-4">
                  <div className="font-mono text-[11px] font-medium text-[#5E6AD2]">
                    Citation extractability
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    &ldquo;Structured <span className="text-foreground">FAQPage</span> schema and concise factual paragraphs raise citation frequency across answer engines.&rdquo;
                  </p>
                  <div className="mt-4 flex items-center justify-between border-t border-border/70 pt-3 font-mono text-xs">
                    <span className="text-muted-foreground">Readiness</span>
                    <span className="font-semibold text-[#10B981]">94 / 100</span>
                  </div>
                </div>
              )}
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}
