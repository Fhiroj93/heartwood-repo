import Link from "next/link";
import { contactLinks, site } from "@/config/site";
import { Treeline } from "./treeline";

/** A signpost at the end of the trail, with one board for each way to go on. */
export function SiteFooter() {
  return (
    <footer className="site-footer on-b">
      <Treeline seed="footer" />
      <nav className="signpost" aria-label="Fhiroj on the web">
        <ul>
          {contactLinks.map(({ label, href }, index) => (
            <li key={label} data-way={index % 2 ? "left" : "right"}>
              <a href={href}>{label}</a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="footer-text">
        <h2>Made by {site.author.name}</h2>
        <p>
          {site.name} is free and open source under the MIT licence. Take it, change it, plant your own. It is not made by GitHub and has no connection with GitHub.
        </p>
        <p className="footer-links">
          <a href={site.repo}>Source code</a>
          <a href={`${site.repo}/issues`}>Report a problem</a>
          <Link href="/privacy">Privacy</Link>
          <a href={`${site.repo}/blob/main/LICENSE`}>MIT licence</a>
        </p>
      </div>
    </footer>
  );
}
