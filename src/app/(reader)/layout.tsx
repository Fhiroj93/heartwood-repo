import { Suspense } from "react";
import { Reader } from "@/components/reader/reader";

/** The reader belongs to the layout, so it stays on the page while the address changes from one repository to the next. */
export default function ReaderLayout({ children }: LayoutProps<"/">) {
  return (
    <main id="content" tabIndex={-1}>
      <Suspense
        fallback={
          <section className="hero on-a">
            <div className="hero-text">
              <p className="lead">Opening the repository.</p>
            </div>
          </section>
        }
      >
        <Reader />
      </Suspense>
      <noscript>
        <p className="no-script">Heartwood needs JavaScript, because your own browser asks GitHub and draws the rings.</p>
      </noscript>
      {children}
    </main>
  );
}
