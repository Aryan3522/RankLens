import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Command as CommandIcon, Search, Settings } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { cn } from "@/lib/utils";
import { CommandPalette } from "./CommandPalette";

const NAV_LINKS = [
  { label: "Site Analyzer", href: "/analyzer", route: true },
  { label: "Capabilities", href: "#capabilities", route: false },
  { label: "Pricing Plans", href: "#pricing", route: false },
  { label: "User Feedback", href: "#feedback", route: false },
  { label: "Rankings Dashboard", href: "/dashboard", route: true },
  { label: "Keyword Tracker", href: "/keywords", route: true },
];

/**
 * Clean, Linear/Stripe-inspired top navigation bar. Fixed 64px height for
 * pixel-exact alignment with the full-screen browser expansion below it.
 */
export function MarketingNav({ authed = false }: { authed?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      <header
        className={cn(
          "fixed inset-x-0 top-0 z-50 h-16 border-b transition-colors duration-200",
          scrolled
            ? "border-border/80 bg-background/95"
            : "border-transparent bg-transparent",
        )}
      >
        <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-4 px-6 sm:px-8 lg:px-12">
          {/* Brand */}
          <Link href="/" className="flex shrink-0 items-center gap-2 text-foreground">
            <span className="grid h-8 w-8 place-items-center rounded-lg border border-border bg-card">
              <CommandIcon className="h-4 w-4 text-[#5E6AD2]" />
            </span>
            <span className="text-base font-semibold tracking-tight">RankLens</span>
          </Link>

          {/* Navigation Links */}
          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
            {NAV_LINKS.map((item) =>
              item.route ? (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-md px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  {item.label}
                </Link>
              ) : (
                <a
                  key={item.href}
                  href={item.href}
                  className="rounded-md px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  {item.label}
                </a>
              ),
            )}
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="grid h-9 w-9 place-items-center rounded-lg border border-border bg-card/60 text-muted-foreground transition-colors hover:text-foreground sm:hidden"
              aria-label="Search"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden items-center gap-2 rounded-lg border border-border bg-card/60 px-3 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground sm:flex"
              aria-label="Open command palette"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Search</span>
              <kbd className="rounded bg-muted px-2 py-0 font-mono text-[10px] text-foreground/80">⌘K</kbd>
            </button>

            <ThemeToggle />

            {authed ? (
              <Link
                href="/dashboard"
                className="grid h-9 w-9 place-items-center rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground"
                aria-label="Dashboard"
              >
                <Settings className="h-4 w-4" />
              </Link>
            ) : (
              <Link
                href="/login"
                className="rounded-lg bg-foreground px-4 py-2 text-xs font-semibold text-background transition-opacity hover:opacity-90"
              >
                Account Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </>
  );
}
