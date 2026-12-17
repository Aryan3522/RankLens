import { motion } from "framer-motion";
import { fadeUp, staggerContainer } from "@/lib/motion";
import { PLATFORMS } from "../data";

const PLATFORM_HEADING: Record<string, string> = {
  Websites: "Websites & Landing Pages",
  "Google Search": "Google Search Rankings",
  "AI Search": "AI Answer Engines",
  YouTube: "YouTube Video SEO",
  Instagram: "Instagram Content Reach",
};

/** Clean hairline-grid showcase of discovery platforms RankLens monitors. */
export function PlatformCoverageSection() {
  return (
    <section id="platforms" className="cv-auto border-t border-border/70 py-24 lg:py-32">
      <div className="mx-auto max-w-[1280px] px-6 sm:px-8 lg:px-12">
        <div className="mb-14 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-xl">
            <span className="font-mono text-xs font-medium text-[#5E6AD2]">Platform coverage</span>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">
              One unified workspace for every discovery surface
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
            Track where your audience discovers your brand across traditional Google search, AI answer engines, and video or social feeds.
          </p>
        </div>

        <motion.div
          variants={staggerContainer(0.05)}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, margin: "-10%" }}
          className="grid grid-cols-1 gap-px overflow-hidden rounded-2xl border border-border/80 bg-border/60 sm:grid-cols-2 lg:grid-cols-5"
        >
          {PLATFORMS.map((p) => (
            <motion.div
              key={p.name}
              variants={fadeUp(0, 16)}
              className="flex flex-col justify-between bg-background p-6 transition-colors hover:bg-muted/20"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="grid h-10 w-10 place-items-center rounded-lg border border-border/80 bg-card/60">
                    <p.icon className="h-4 w-4" style={{ color: `hsl(${p.accent})` }} />
                  </span>
                  {p.status === "soon" ? (
                    <span className="font-mono text-[11px] font-medium text-muted-foreground">Soon</span>
                  ) : (
                    <span className="inline-flex items-center gap-2 font-mono text-[11px] font-medium text-[#10B981]">
                      <span className="h-2 w-2 rounded-full bg-[#10B981]" /> Live
                    </span>
                  )}
                </div>

                <h3 className="mt-6 text-base font-semibold tracking-tight text-foreground">
                  {PLATFORM_HEADING[p.name] ?? p.name}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.desc}</p>
              </div>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}
