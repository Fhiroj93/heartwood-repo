"use client";

import { site } from "@/config/site";

/** Shown when a part of the site stops working. */
export default function ErrorPage({ retry }: { error: Error; retry: () => void }) {
  return (
    <main className="small-page on-a" id="content" tabIndex={-1}>
      <div className="fallen" aria-hidden="true" />
      <h1>A branch fell across the path.</h1>
      <p>Something on this page stopped working. Trying again often helps. If it does not, please tell us what you did just before.</p>
      <button type="button" className="button" onClick={retry}>
        Try again
      </button>
      <a className="text-button" href={`${site.repo}/issues`}>
        Report a problem
      </a>
    </main>
  );
}
