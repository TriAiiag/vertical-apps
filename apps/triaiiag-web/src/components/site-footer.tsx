import Link from "next/link";

const FOOTER_ITEMS = [
  { href: "/jayeone-os", label: "Jayeone OS" },
  { href: "/research", label: "Research" },
  { href: "/ai-engineering", label: "AI Engineering" },
  { href: "/about", label: "About" },
] as const;

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <nav aria-label="Footer navigation">
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {FOOTER_ITEMS.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="flex min-h-[44px] items-center text-sm text-muted-foreground transition-colors hover:text-primary"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {/* Trade-name notice only — the registered-entity line ships after owner fact B1. */}
        <p className="mt-4 text-sm text-muted-foreground">© 2026 TriAiiag</p>
      </div>
    </footer>
  );
}
