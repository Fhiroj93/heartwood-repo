import Link from "next/link";
import { site } from "@/config/site";
import { DayNight } from "./day-night";
import { Mark } from "./mark";

export function SiteHeader() {
  return (
    <header className="site-header">
      <Link href="/" className="wordmark" aria-label={`${site.name}, start page`}>
        <Mark />
        {site.name}
      </Link>
      <nav className="hanging" aria-label="Site">
        <Link href="/privacy" className="is-extra">
          Privacy
        </Link>
        <a href={site.repo}>GitHub</a>
        <DayNight />
      </nav>
    </header>
  );
}
