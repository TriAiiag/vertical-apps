import Link from "next/link";
import { Menu } from "lucide-react";

const NAV_ITEMS = [
  { href: "/jayeone-os", label: "Jayeone OS" },
  { href: "/research", label: "Research" },
  { href: "/ai-engineering", label: "AI Engineering" },
  { href: "/about", label: "About" },
] as const;

export function SiteHeader() {
  return (
    <header className="border-b border-border bg-surface">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex h-16 items-center justify-between">
          <Link
            href="/"
            aria-label="TriAiiag — home"
            className="font-serif text-xl font-bold tracking-tight text-primary transition-colors hover:text-primary-hover"
          >
            TriAiiag
          </Link>

          <nav aria-label="Main navigation" className="hidden sm:block">
            <ul className="flex items-center gap-1">
              {NAV_ITEMS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="flex min-h-[44px] items-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <details className="relative sm:hidden">
            <summary
              aria-label="Open navigation menu"
              className="flex min-h-[44px] min-w-[44px] cursor-pointer list-none items-center justify-center rounded-md border border-border bg-surface text-foreground transition-colors hover:bg-muted [&::-webkit-details-marker]:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </summary>
            <nav
              aria-label="Mobile navigation"
              className="absolute right-0 top-full z-10 mt-2 w-48 rounded-lg border border-border bg-surface py-2 shadow-lg"
            >
              <ul>
                {NAV_ITEMS.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="flex min-h-[44px] items-center px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted hover:text-primary"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}
