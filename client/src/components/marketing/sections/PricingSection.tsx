import { useState } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fadeUp, staggerContainer } from "@/lib/motion";
import { PRICING_CURRENCY, PRICING_TIERS } from "../data";

/**
 * Clean, transparent pricing section synced with `/pricing`.
 * Free tier launches the analyzer directly; paid tiers route to `/pricing` checkout.
 */
export function PricingSection() {
  const [annual, setAnnual] = useState(true);

  return (
    <section id="pricing" className="cv-auto border-t border-border/70 py-24 lg:py-32">
      <div className="mx-auto max-w-[1280px] px-6 sm:px-8 lg:px-12">
        <div className="mb-14 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-xl">
            <span className="font-mono text-xs font-medium text-[#5E6AD2]">Pricing plans</span>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">
              Simple, reasonable plans for every stage
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">
              Every core SEO and AI visibility analysis is free forever. Upgrade only when you want cloud sync, faster runs, or team automation.
            </p>
          </div>

          <div className="inline-flex w-fit items-center gap-1 rounded-lg border border-border/80 bg-muted/40 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setAnnual(false)}
              className={cn(
                "relative rounded-md px-4 py-2 transition-colors",
                !annual ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {!annual && (
                <motion.span
                  layoutId="mkt-billing-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  className="absolute inset-0 -z-10 rounded-md border border-border/80 bg-background shadow-sm"
                />
              )}
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setAnnual(true)}
              className={cn(
                "relative rounded-md px-4 py-2 transition-colors",
                annual ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {annual && (
                <motion.span
                  layoutId="mkt-billing-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  className="absolute inset-0 -z-10 rounded-md border border-border/80 bg-background shadow-sm"
                />
              )}
              <span className="flex items-center gap-2">
                Annual <span className="font-mono text-[11px] text-[#10B981]">Save up to 20%</span>
              </span>
            </button>
          </div>
        </div>

        <motion.div
          variants={staggerContainer(0.06)}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, margin: "-10%" }}
          className="grid grid-cols-1 gap-6 lg:grid-cols-3"
        >
          {PRICING_TIERS.map((tier) => {
            const price = annual ? tier.annual : tier.monthly;
            const href = price === 0 ? "/analyzer" : "/pricing";
            const ctaLabel =
              price === 0 ? "Start free audit" : tier.name === "Pro" ? "Upgrade to Pro" : "Choose Enterprise plan";
            return (
              <motion.div
                key={tier.name}
                variants={fadeUp(0, 16)}
                className={cn(
                  "mkt-card relative flex flex-col rounded-2xl p-8",
                  tier.highlighted && "border-[#5E6AD2]/60 ring-1 ring-[#5E6AD2]/30",
                )}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold tracking-tight">{tier.name} Tier Plan</h3>
                  {tier.highlighted && (
                    <span className="rounded-full bg-[#5E6AD2]/15 px-3 py-1 font-mono text-[10px] font-semibold uppercase text-[#5E6AD2]">
                      Best value
                    </span>
                  )}
                </div>

                <p className="mt-2 min-h-10 text-sm leading-relaxed text-muted-foreground">{tier.tagline}</p>

                <div className="mt-6 flex items-baseline gap-2 border-b border-border/70 pb-6">
                  <span className="text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">
                    {PRICING_CURRENCY}
                    {price}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {price === 0 ? "/ forever" : annual ? "/ mo, billed yearly" : "/ mo"}
                  </span>
                </div>

                <div className="mt-6 text-xs font-medium text-[#5E6AD2]">{tier.highlight}</div>

                <ul className="mt-4 flex-1 space-y-3 text-sm">
                  {tier.features.map((f) => (
                    <li key={f} className="flex items-start gap-3">
                      <Check className="mt-1 h-4 w-4 shrink-0 text-[#10B981]" />
                      <span className="text-muted-foreground">{f}</span>
                    </li>
                  ))}
                </ul>

                <Link href={href} className="mt-8">
                  <Button
                    variant={tier.highlighted ? "default" : "outline"}
                    className={cn(
                      "w-full rounded-lg font-semibold",
                      tier.highlighted && "bg-foreground text-background hover:opacity-90",
                    )}
                    size="lg"
                  >
                    {ctaLabel}
                  </Button>
                </Link>
              </motion.div>
            );
          })}
        </motion.div>
      </div>
    </section>
  );
}
