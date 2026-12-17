import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { fadeUp, staggerContainer } from "@/lib/motion";
import { HOW_IT_WORKS } from "../data";

/**
 * Clean 4-column hairline-divided workflow grid (Vercel / Linear style)
 * with a scroll-linked top progress indicator.
 */
export function HowItWorksSection() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "end center"],
  });
  const lineScale = useTransform(scrollYProgress, [0.1, 0.8], [0, 1]);

  return (
    <section id="how" ref={sectionRef} className="cv-auto border-t border-border/70 py-24 lg:py-32">
      <div className="mx-auto max-w-[1280px] px-6 sm:px-8 lg:px-12">
        <div className="mb-14 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-xl">
            <span className="font-mono text-xs font-medium text-[#5E6AD2]">How it works</span>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">
              From URL to action plan in seconds
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
            Every scan renders your live DOM, executes Lighthouse telemetry, and maps 12 extractability signals automatically.
          </p>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-border/80 bg-border/60">
          {/* Scroll-driven hairline accent across the top of the grid */}
          <div className="h-[2px] w-full bg-border/50">
            <motion.div
              style={{ scaleX: lineScale }}
              className="h-full w-full origin-left bg-[#5E6AD2]"
            />
          </div>

          <motion.ol
            variants={staggerContainer(0.06)}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, margin: "-10%" }}
            className="m-0 grid list-none grid-cols-1 gap-px p-0 sm:grid-cols-2 lg:grid-cols-4"
          >
            {HOW_IT_WORKS.map((s, i) => (
              <motion.li
                key={s.step}
                variants={fadeUp(0, 16)}
                className="flex flex-col justify-between bg-background p-6 sm:p-8"
              >
                <div>
                  <div className="flex items-center justify-between font-mono text-xs text-muted-foreground">
                    <span>0{i + 1}</span>
                    <span className="text-[#5E6AD2]">{s.step}</span>
                  </div>
                  <h3 className="mt-6 text-lg font-semibold tracking-tight text-foreground">{s.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.desc}</p>
                </div>
              </motion.li>
            ))}
          </motion.ol>
        </div>
      </div>
    </section>
  );
}
