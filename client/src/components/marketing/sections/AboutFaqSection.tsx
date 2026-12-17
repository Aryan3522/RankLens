import { BookOpen, CalendarClock, Check, ChevronRight, ExternalLink } from "lucide-react";
import { FaqExplorer } from "../FaqExplorer";
import {
  FAQS,
  PUBLISHED_ISO,
  PUBLISHED_LABEL,
  SOURCES,
  UPDATED_ISO,
  UPDATED_LABEL,
  WHAT_WE_MEASURE,
} from "../data";

/**
 * Clean editorial E-E-A-T credibility block + Stripe/Linear-style FAQ list.
 */
export function AboutFaqSection() {
  return (
    <>
      <section id="about" className="cv-auto border-t border-border/70 py-24 lg:py-32">
        <div className="mx-auto max-w-[1280px] px-6 sm:px-8 lg:px-12">
          <div className="flex flex-col justify-between gap-6 border-b border-border/70 pb-10 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <span className="font-mono text-xs font-medium text-[#5E6AD2]">Methodology</span>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">
                Built on transparent signals
              </h2>
              <p className="byline mt-4 text-base leading-relaxed text-muted-foreground">
                <strong className="font-semibold text-foreground">RankLens</strong> is maintained by SEO and AI-search researchers — every score traces back to a concrete DOM, Lighthouse, or schema signal.
              </p>
            </div>

            <p className="flex shrink-0 items-center gap-2 font-mono text-xs text-muted-foreground">
              <CalendarClock className="h-3.5 w-3.5 text-[#5E6AD2]" />
              <span>
                Published <time dateTime={PUBLISHED_ISO}>{PUBLISHED_LABEL}</time> · Updated{" "}
                <time dateTime={UPDATED_ISO}>{UPDATED_LABEL}</time>
              </span>
            </p>
          </div>

          <div className="mt-12 grid gap-12 lg:grid-cols-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold tracking-tight">
                <Check className="h-4 w-4 text-[#10B981]" /> What every analysis measures
              </h3>
              <ul className="mt-6 divide-y divide-border/60 text-sm text-muted-foreground">
                {WHAT_WE_MEASURE.map((item) => (
                  <li key={item} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                    <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-[#5E6AD2]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="flex items-center gap-2 text-base font-semibold tracking-tight">
                <BookOpen className="h-4 w-4 text-[#5E6AD2]" /> Sources &amp; standards we build on
              </h3>
              <ul className="mt-6 divide-y divide-border/60 text-sm">
                {SOURCES.map((s) => (
                  <li key={s.href} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                    <ExternalLink className="mt-1 h-4 w-4 shrink-0 text-[#5E6AD2]" />
                    <a
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground hover:decoration-foreground"
                    >
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section id="faq" className="cv-auto border-t border-border/70 py-24 lg:py-32">
        <div className="mx-auto max-w-[1280px] px-6 sm:px-8 lg:px-12">
          <div className="grid gap-12 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <span className="font-mono text-xs font-medium text-[#5E6AD2]">FAQ</span>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                Frequently asked questions about RankLens
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                Everything you need to know about how RankLens evaluates Google search rankings, AI answer engine visibility, and browser-private storage.
              </p>
            </div>
            <div className="lg:col-span-8">
              <FaqExplorer faqs={FAQS} />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
