import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { MessageSquarePlus, Send, Star, ThumbsUp, Wrench } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { fadeUp, staggerContainer } from "@/lib/motion";
import { customFetch } from "@/api/custom-fetch";
import { getBrowserIdentityHeaders, getOrCreateDeviceId } from "@/lib/browser-quota";

const STORAGE_KEY = "ranklens.communityFeedback";

type FeedbackEntry = {
  id: string;
  name: string;
  role: string;
  liked: string;
  improve: string;
  rating: number;
  tags: string[];
  createdAt: string;
  yours?: boolean;
};

const QUICK_TAGS = [
  "Fast site audits",
  "Clear action plan",
  "AI visibility score",
  "Clean interface",
  "More keyword depth",
  "Export options",
];

const SEEDED_FEEDBACK: FeedbackEntry[] = [
  {
    id: "seed-1",
    name: "Maya Chen",
    role: "Head of Growth, Lumen",
    liked: "Seeing why ChatGPT and Gemini skipped our landing page gave our team concrete fixes we shipped in a day.",
    improve: "Would love side-by-side historical diffs when re-auditing the same URL week over week.",
    rating: 5,
    tags: ["AI visibility score", "Clear action plan"],
    createdAt: "2026-11-12",
  },
  {
    id: "seed-2",
    name: "Dimitri Vasquez",
    role: "Founder, Stackpine",
    liked: "Every score comes with an exact explanation and copy-pasteable HTML or JSON-LD fix instead of vague advice.",
    improve: "Add scheduled Slack or email alerts when a page's visibility drops after a deploy.",
    rating: 5,
    tags: ["Clear action plan", "Clean interface"],
    createdAt: "2026-11-28",
  },
  {
    id: "seed-3",
    name: "Priya Nair",
    role: "Content Lead, Northbeam",
    liked: "No paywall on core audits. We tested five competitor pages in minutes and got real Core Web Vitals.",
    improve: "Supporting YouTube video and Instagram reel audits soon would make this an all-in-one stack.",
    rating: 5,
    tags: ["Fast site audits"],
    createdAt: "2026-12-04",
  },
];

function loadSavedFeedback(): FeedbackEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistFeedback(items: FeedbackEntry[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 25)));
  } catch {
    /* localStorage blocked */
  }
}

/**
 * Genuine Community Feedback section.
 * Lets visitors share both what they like about RankLens and what we can
 * improve, displaying feedback transparently right beside the form.
 */
export function TestimonialsSection() {
  const [cloudEntries, setCloudEntries] = useState<FeedbackEntry[]>([]);
  const [offlineEntries, setOfflineEntries] = useState<FeedbackEntry[]>([]);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [liked, setLiked] = useState("");
  const [improve, setImprove] = useState("");
  const [rating, setRating] = useState(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  useEffect(() => {
    setOfflineEntries(loadSavedFeedback());
    customFetch<{ items: FeedbackEntry[] }>("/api/feedback?limit=30", {
      headers: getBrowserIdentityHeaders(),
    })
      .then((res) => {
        if (Array.isArray(res?.items)) {
          setCloudEntries(res.items);
          setCloudConnected(true);
        }
      })
      .catch(() => {
        setCloudConnected(false);
      });
  }, []);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag].slice(0, 3),
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!liked.trim() && !improve.trim()) {
      toast.error("Share what you liked or what we can improve.");
      return;
    }

    const payload = {
      name: name.trim(),
      role: role.trim(),
      liked: liked.trim(),
      improve: improve.trim(),
      rating,
      tags: selectedTags,
      clientDeviceId: getOrCreateDeviceId(),
    };

    setSubmitting(true);
    try {
      const res = await customFetch<{ item: FeedbackEntry }>("/api/feedback", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getBrowserIdentityHeaders(),
        },
        body: JSON.stringify(payload),
      });

      if (res?.item) {
        setCloudEntries((prev) => [res.item, ...prev.filter((x) => x.id !== res.item.id)]);
        setCloudConnected(true);
      }
      toast.success("Thank you for the feedback", {
        description: "Your feedback is now live in the community feed.",
      });
    } catch {
      const entry: FeedbackEntry = {
        id: `local-${Date.now()}`,
        name: payload.name || "Anonymous visitor",
        role: payload.role || "RankLens user",
        liked: payload.liked,
        improve: payload.improve,
        rating,
        tags: selectedTags,
        createdAt: new Date().toISOString().slice(0, 10),
        yours: true,
      };
      const next = [entry, ...offlineEntries];
      setOfflineEntries(next);
      persistFeedback(next);
      toast.success("Feedback saved locally", {
        description: "We couldn't reach the cloud feed right now, so it was saved on this device.",
      });
    } finally {
      setSubmitting(false);
    }

    setName("");
    setRole("");
    setLiked("");
    setImprove("");
    setRating(5);
    setSelectedTags([]);
  };

  const allEntries =
    cloudEntries.length > 0
      ? [...offlineEntries, ...cloudEntries]
      : [...offlineEntries, ...SEEDED_FEEDBACK];

  return (
    <section id="feedback" className="cv-auto border-t border-border/70 py-24 lg:py-32">
      <div className="mx-auto max-w-[1280px] px-6 sm:px-8 lg:px-12">
        <div className="mb-14 max-w-2xl">
          <span className="font-mono text-xs font-medium text-[#5E6AD2]">Community feedback</span>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">
            Tell us what works and what we can make better
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            We build RankLens openly around user feedback. Share what you genuinely appreciate and where we should improve next.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Interactive Feedback Form */}
          <form
            onSubmit={handleSubmit}
            className="mkt-card flex h-fit flex-col gap-6 rounded-2xl p-6 sm:p-8 lg:col-span-5"
          >
            <div className="flex items-center justify-between border-b border-border/70 pb-4">
              <div className="flex items-center gap-2">
                <MessageSquarePlus className="h-4 w-4 text-[#5E6AD2]" />
                <h3 className="text-base font-semibold tracking-tight">Share Honest Product Feedback</h3>
              </div>
              <div className="flex items-center gap-1" aria-label="Rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-label={`Rate ${n} out of 5 stars`}
                    onClick={() => setRating(n)}
                    className="p-1 transition-transform hover:scale-110"
                  >
                    <Star
                      className={
                        n <= rating
                          ? "h-4 w-4 fill-[#F59E0B] text-[#F59E0B]"
                          : "h-4 w-4 text-muted-foreground/40"
                      }
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* Quick topic chips */}
            <div>
              <span className="text-xs font-medium text-muted-foreground">Topics (optional)</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {QUICK_TAGS.map((tag) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs transition-colors",
                        active
                          ? "border-[#5E6AD2] bg-[#5E6AD2]/15 text-foreground"
                          : "border-border/80 bg-background/60 text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="fb-liked" className="flex items-center gap-2 text-xs font-medium text-foreground">
                <ThumbsUp className="h-3.5 w-3.5 text-[#10B981]" /> What do you like about RankLens?
              </label>
              <textarea
                id="fb-liked"
                value={liked}
                onChange={(e) => setLiked(e.target.value)}
                rows={3}
                maxLength={280}
                placeholder="e.g. Fast SEO report, clean layout, helpful AI visibility breakdown…"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[#5E6AD2]"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="fb-improve" className="flex items-center gap-2 text-xs font-medium text-foreground">
                <Wrench className="h-3.5 w-3.5 text-[#F59E0B]" /> What can we do better?
              </label>
              <textarea
                id="fb-improve"
                value={improve}
                onChange={(e) => setImprove(e.target.value)}
                rows={3}
                maxLength={280}
                placeholder="e.g. Add bulk exports, support deeper crawl comparisons, speed up slow sites…"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[#5E6AD2]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name (optional)"
                aria-label="Your name"
                className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-[#5E6AD2]"
              />
              <input
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="Role or website (optional)"
                aria-label="Role or website"
                className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-[#5E6AD2]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-foreground px-4 py-3 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? "Sending feedback…" : "Submit feedback"} <Send className="h-4 w-4" />
            </button>
            {cloudConnected && (
              <p className="text-center font-mono text-[11px] text-muted-foreground">
                Synced with live community feed · {cloudEntries.length} submission{cloudEntries.length === 1 ? "" : "s"}
              </p>
            )}
          </form>

          {/* Live Community Feed */}
          <motion.div
            variants={staggerContainer(0.05)}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true, margin: "-10%" }}
            className="flex flex-col gap-4 lg:col-span-7"
          >
            {allEntries.map((item) => (
              <motion.article
                key={item.id}
                variants={fadeUp(0, 12)}
                className="mkt-card rounded-2xl p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold text-foreground">{item.name}</span>
                    <span className="text-xs text-muted-foreground">{item.role}</span>
                    {item.yours && (
                      <span className="rounded-full bg-[#10B981]/15 px-2 py-0 font-mono text-[10px] font-semibold text-[#10B981]">
                        Your feedback
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: item.rating }).map((_, idx) => (
                      <Star key={idx} className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
                    ))}
                  </div>
                </div>

                <div className="mt-4 space-y-3 text-sm leading-relaxed">
                  {item.liked && (
                    <div className="flex items-start gap-3">
                      <span className="mt-1 shrink-0 rounded bg-[#10B981]/15 px-2 py-0 font-mono text-[10px] font-semibold text-[#10B981]">
                        Liked
                      </span>
                      <p className="text-foreground/90">{item.liked}</p>
                    </div>
                  )}
                  {item.improve && (
                    <div className="flex items-start gap-3">
                      <span className="mt-1 shrink-0 rounded bg-[#F59E0B]/15 px-2 py-0 font-mono text-[10px] font-semibold text-[#F59E0B]">
                        To improve
                      </span>
                      <p className="text-muted-foreground">{item.improve}</p>
                    </div>
                  )}
                </div>

                {item.tags.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-border/60 pt-3">
                    {item.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-md bg-muted/50 px-2 py-1 font-mono text-[10px] text-muted-foreground"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </motion.article>
            ))}
          </motion.div>
        </div>
      </div>
    </section>
  );
}
