import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";

type Faq = { q: string; a: string };

/**
 * Clean, Stripe/Linear-style searchable FAQ list with 1px hairline dividers.
 */
export function FaqExplorer({ faqs }: { faqs: Faq[] }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<number | null>(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return faqs
      .map((f, i) => ({ ...f, i }))
      .filter((f) => !q || f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q));
  }, [faqs, query]);

  return (
    <div className="w-full">
      <div className="mb-6 flex items-center gap-3 rounded-lg border border-border/80 bg-card/40 px-4 py-2 focus-within:border-[#5E6AD2]">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search questions…"
          className="w-full bg-transparent py-1 text-sm outline-none placeholder:text-muted-foreground/60"
          aria-label="Search FAQs"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        )}
      </div>

      <div className="divide-y divide-border/70 border-y border-border/70">
        {filtered.map((f) => {
          const isOpen = open === f.i;
          return (
            <div key={f.i} className="group">
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : f.i)}
                className="flex w-full items-center justify-between gap-4 py-5 text-left"
                aria-expanded={isOpen}
              >
                <span className="text-sm font-medium tracking-tight text-foreground sm:text-base">{f.q}</span>
                <Plus
                  className={cn(
                    "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:text-foreground",
                    isOpen && "rotate-45 text-[#5E6AD2]",
                  )}
                />
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                    className="overflow-hidden"
                  >
                    <p className="pb-5 pr-8 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="py-8 text-center text-sm text-muted-foreground">
            No questions match &ldquo;{query}&rdquo;. Try another keyword.
          </div>
        )}
      </div>
    </div>
  );
}
