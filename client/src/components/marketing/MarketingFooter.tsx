import { Link } from "wouter";
import { Command as CommandIcon } from "lucide-react";

const FOOTER_COLUMNS = [
  {
    heading: "Product & Tools",
    links: [
      { label: "Google SEO Overview", href: "#product", anchor: true },
      { label: "AI Visibility Audit", href: "#capabilities", anchor: true },
      { label: "Site SEO Analyzer", href: "/analyzer", anchor: false },
      { label: "Rankings Dashboard", href: "/dashboard", anchor: false },
    ],
  },
  {
    heading: "Workspace Features",
    links: [
      { label: "Keyword Rank Tracker", href: "/keywords", anchor: false },
      { label: "Project Workspaces", href: "/projects", anchor: false },
      { label: "Saved Audit Reports", href: "/reports", anchor: false },
      { label: "Transparent Pricing Plans", href: "#pricing", anchor: true },
    ],
  },
  {
    heading: "Resources & Indexing",
    links: [
      { label: "Audit Methodology", href: "#about", anchor: true },
      { label: "Frequently Asked Questions", href: "#faq", anchor: true },
      { label: "Account Sign In", href: "/login", anchor: false },
      { label: "XML Sitemap", href: "/sitemap.xml", anchor: true },
      { label: "Robots Policy", href: "/robots.txt", anchor: true },
      { label: "Contact Support", href: "mailto:contact@ranklens.app", anchor: true },
    ],
  },
];

/** Clean multi-column SaaS footer aligned to the global 1280px container. */
export function MarketingFooter() {
  return (
    <footer className="border-t border-border/70 py-16">
      <div className="mx-auto max-w-[1280px] px-6 sm:px-8 lg:px-12">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-12">
          <div className="md:col-span-5">
            <Link href="/" className="inline-flex items-center gap-2 font-semibold text-foreground">
              <span className="grid h-8 w-8 place-items-center rounded-lg border border-border bg-card">
                <CommandIcon className="h-4 w-4 text-[#5E6AD2]" />
              </span>
              <span className="text-base tracking-tight">RankLens</span>
            </Link>
            <p className="mt-4 max-w-xs text-xs leading-relaxed text-muted-foreground">
              SEO and AI visibility intelligence built on transparent DOM, Lighthouse, and answer-engine citation signals.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            {FOOTER_COLUMNS.map((col) => (
              <div key={col.heading}>
                <div className="text-xs font-semibold text-foreground">{col.heading}</div>
                <ul className="mt-4 space-y-3 text-xs text-muted-foreground">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      {l.anchor ? (
                        <a href={l.href} className="transition-colors hover:text-foreground">
                          {l.label}
                        </a>
                      ) : (
                        <Link href={l.href} className="transition-colors hover:text-foreground">
                          {l.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-border/60 pt-8 text-xs text-muted-foreground sm:flex-row">
          <span>© 2026 RankLens. All rights reserved.</span>
          <span>100% free core analysis · History stored privately in your browser</span>
        </div>
      </div>
    </footer>
  );
}
