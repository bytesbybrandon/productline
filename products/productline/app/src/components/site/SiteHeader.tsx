import { Link, NavLink } from "react-router-dom";
import { Logo } from "@/components/archline/Logo";
import { cn } from "@/lib/utils";

export const EVENTLINE_REPO = "https://github.com/bytesbybrandon/productline/tree/main/products/eventline";
export const EVENTLINE_DOCS = "https://bytesbybrandon.github.io/productline/eventline/";
export const PRODUCTLINE_SITE = "https://bytesbybrandon.github.io/productline/";
export const EVENTLINE_SITE = `${PRODUCTLINE_SITE}eventline/`;
export const FRONTLINE_SITE = `${PRODUCTLINE_SITE}frontline/`;

const SIBLINGS = [["productline", PRODUCTLINE_SITE], ["eventline", EVENTLINE_SITE], ["frontline", FRONTLINE_SITE]];

/** `wide` is part of a blueprint sheet: edge to edge, and it scrolls away with it. */
export function SiteHeader({ wide }: { wide?: boolean }) {
  return (
    <header className={wide ? "border-b border-foreground/25" : "sticky top-0 z-30 border-b bg-background/90 backdrop-blur"}>
      <div className={cn("flex h-16 items-center gap-3", wide ? "al-wrap" : "mx-auto max-w-6xl px-4 sm:px-6")}>
        <Link to="/" aria-label="archline home" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo />
        </Link>
        <nav aria-label="Site" className="ml-auto flex items-center gap-6 text-[0.95rem] font-medium sm:gap-8">
          <NavLink to="/docs" className={({ isActive }) => cn("transition-colors hover:text-primary", isActive && "text-primary")}>
            Docs
          </NavLink>
          {SIBLINGS.map(([name, href]) => (
            <a key={name} href={href} className="hidden transition-colors hover:text-primary md:block">
              {name}
            </a>
          ))}
          <Link
            to="/app"
            className="flex min-h-10 items-center rounded-xl border border-current px-4 transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground"
          >
            Open archline
          </Link>
        </nav>
      </div>
    </header>
  );
}
