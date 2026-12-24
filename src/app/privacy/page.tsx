import type { Metadata } from "next";
import { site } from "@/config/site";

export const metadata: Metadata = {
  title: "Privacy",
  description: "Which services your browser asks when you read a repository with Heartwood, what each of them gets to know, and what stays with you.",
  alternates: { canonical: "/privacy" },
};

/** Every address this site can talk to, and what is said there. */
const VISITS: { who: string; at?: string; what: string }[] = [
  { who: "GitHub", at: "api.github.com, raw.githubusercontent.com", what: "Your browser asks GitHub directly for the repository you paste. If you add a GitHub token, it goes to GitHub and nowhere else. It is kept in the open page only, and a reload forgets it." },
  { who: "Package registries", at: "registry.npmjs.org, pypi.org, api.deps.dev", what: "They get the names of the packages that the project uses, to find the newest versions and licences." },
  { who: "The list of known security problems", at: "api.osv.dev", what: "It gets the names and versions of those packages. It is a free service by Google and the open source community." },
  { who: "Your AI provider", what: "Only after you connect a key and press the button. Then your browser sends the README, up to six files, a list of file names and the main results of the report straight to the provider you chose. From there on, the rules of that provider count." },
  { who: "This site", at: "heartwood-repo.vercel.app", what: "It sends you the pages and the saved examples. Like every web host, Vercel sees technical data such as your IP address when your browser asks for a page. We do not use it. The site never learns your keys. A link to a report has the name of the repository in it, so the host can see that name." },
];

export default function Privacy() {
  return (
    <main className="small-page on-a" id="content" tabIndex={-1}>
      <h1>We collect nothing.</h1>
      <p>Heartwood has no account, no database, no cookies, no analytics and no adverts. The report is made in your own browser. These are the places it asks on the way.</p>
      <dl className="visits">
        {VISITS.map(({ who, at, what }) => (
          <div key={who}>
            <dt>
              {who}
              {at && <small>{at}</small>}
            </dt>
            <dd>{what}</dd>
          </div>
        ))}
        <div>
          <dt>What stays on your device</dt>
          <dd>Day or night, so the page looks the way you left it. The reports of this visit, until you close the tab, so nothing is asked twice. Your AI key, only if you tick “Remember until I close this tab”. “Forget key” removes it at once.</dd>
        </div>
      </dl>
      <p>
        The code is public, so you can <a href={site.repo}>check all of this</a>. If something is unclear, <a href={`mailto:${site.author.email}`}>write to us</a>.
      </p>
    </main>
  );
}
