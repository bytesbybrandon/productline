import { Link } from "react-router-dom";

const LICENSE = "https://github.com/bytesbybrandon/productline/tree/main/products/frontline#license";

/** The end of frontline's public pages: its own links, and the four products in the order and words every product uses. */
export const Family = () => (
  <>
    <nav className="foot__links" aria-label="Footer">
      <Link to="/app/">App</Link>
      <Link to="/docs/">Docs</Link>
      <a href="https://www.npmjs.com/package/frontline-axi">npm</a>
      <a href="https://github.com/bytesbybrandon/productline">Source on GitHub</a>
      <a href={LICENSE}>License</a>
      <a href={`${__SITE_BASE__}privacy/`}>Privacy</a>
    </nav>
    <nav className="family" aria-label="Products">
      <ul>
        <li><a href={__SITE_BASE__}>productline</a><p>All three sides in one project</p></li>
        <li><a href={__EVENTLINE_BASE__}>eventline</a><p>What the system does</p></li>
        <li><a href={__ARCHLINE_BASE__}>archline</a><p>How it runs</p></li>
        <li><Link to="/" aria-label="frontline, this product">frontline</Link><p>What people see</p></li>
      </ul>
    </nav>
  </>
);
