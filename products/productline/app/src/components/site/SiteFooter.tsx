import { Link } from "react-router-dom";
import { Logo } from "@/components/archline/Logo";
import { EVENTLINE_SITE, FRONTLINE_SITE, PRODUCTLINE_SITE } from "./SiteHeader";

const REPO = "https://github.com/bytesbybrandon/productline";
const LICENSE = `${REPO}/tree/main/products/archline#license`;

// The same four, in the same order and words, end every product's pages.
const PRODUCTS = [
  { name: "productline", says: "All three sides in one project", href: PRODUCTLINE_SITE },
  { name: "eventline", says: "What the system does", href: EVENTLINE_SITE },
  { name: "archline", says: "How it runs" },
  { name: "frontline", says: "What people see", href: FRONTLINE_SITE },
];

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="al-wrap flex flex-col gap-6 py-10 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
          <Logo />
          <p className="text-sm text-muted-foreground">Your work is saved in your browser, not on a server.</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-8 gap-y-2 text-sm font-medium">
          <Link to="/app" className="hover:text-primary">Open archline</Link>
          <Link to="/docs" className="hover:text-primary">Docs</Link>
          <a href="https://www.npmjs.com/package/archline-axi" className="hover:text-primary">npm</a>
          <a href={REPO} className="hover:text-primary">Source on GitHub</a>
          <a href={LICENSE} className="hover:text-primary">License</a>
          <a href={`${PRODUCTLINE_SITE}privacy/`} className="hover:text-primary">Privacy</a>
        </nav>
      </div>
      <nav aria-label="Products" className="al-wrap border-t py-8">
        <ul className="grid grid-cols-2 gap-x-8 gap-y-5 text-sm lg:grid-cols-4">
          {PRODUCTS.map(({ name, says, href }) => (
            <li key={name}>
              {href ? <a href={href} className="font-semibold underline underline-offset-4 hover:text-primary">{name}</a> : <Link to="/" aria-label="archline, this product" className="font-semibold hover:text-primary">{name}</Link>}
              <p className="mt-1 text-muted-foreground">{says}</p>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}
