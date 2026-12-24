import type { Page, Route } from "@playwright/test";

/** Plays GitHub and the package registries for a small made-up repository, so the tests need no network and no requests. */

const REPO = "kaveri/tea-timer";
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.now();
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();

const repo = {
  name: "tea-timer",
  owner: { login: "kaveri", type: "User" },
  description: "A timer that knows how long your tea needs",
  homepage: null,
  topics: [],
  stargazers_count: 12,
  forks_count: 1,
  open_issues_count: 1,
  license: null,
  created_at: ago(420),
  pushed_at: ago(3),
  size: 120,
  default_branch: "main",
  archived: false,
  fork: false,
  has_issues: true,
};

const commits = Array.from({ length: 60 }, (_, index) => {
  const login = index % 4 ? "kaveri" : "arun";
  return { sha: `${index}`.padStart(40, "a"), author: { login, type: "User" }, commit: { message: `Teach the timer about tea number ${index}`, author: { name: login, date: ago(3 + index * 7) } }, parents: [{}] };
});

const readme = `# Tea timer

A timer that knows how long your tea needs.

<img src=x onerror="document.title='broken'"> <script>document.title = "broken"</script>

[The recipes](docs/recipes.md)
`;

const files: Record<string, string> = {
  "README.md": readme,
  "package.json": JSON.stringify({ name: "tea-timer-kaveri", version: "1.2.0", main: "index.js", scripts: { start: "node index.js" }, dependencies: { lodash: "4.17.15" } }),
  "index.js": "const kettle = require('./src/kettle');\nkettle.start();\n",
  "src/kettle.js": "exports.start = () => setTimeout(() => console.log('Your tea is ready'), 180000);\n",
};

const advisory = {
  id: "GHSA-test-test-test",
  summary: "A made-up problem in lodash",
  database_specific: { severity: "HIGH" },
  affected: [{ package: { name: "lodash", ecosystem: "npm" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "4.17.21" }] }] }],
};

const answers: Record<string, unknown> = {
  [`api.github.com/repos/${REPO}`]: repo,
  [`api.github.com/repos/${REPO}/commits`]: commits,
  [`api.github.com/repos/${REPO}/git/trees/main`]: { truncated: false, tree: Object.entries(files).map(([path, text]) => ({ path, type: "blob", size: text.length })) },
  [`api.github.com/repos/${REPO}/releases`]: [{ tag_name: "v1.0.0", published_at: ago(200), created_at: ago(200), prerelease: false }],
  [`api.github.com/repos/${REPO}/issues`]: [{ user: { login: "meera", type: "User" }, author_association: "NONE", created_at: ago(30), closed_at: ago(28), comments: 2 }],
  [`api.github.com/repos/${REPO}/languages`]: { JavaScript: 2400 },
  "registry.npmjs.org/lodash/latest": { version: "4.18.1", license: "MIT" },
  "api.osv.dev/v1/querybatch": { results: [{ vulns: [{ id: advisory.id }] }] },
  [`api.osv.dev/v1/vulns/${advisory.id}`]: advisory,
};

const guide = {
  what: "Request sends HTTP requests with very little code.",
  how: "One function takes an address and options, and a `Request` object does the work.",
  stops: [
    { path: "README.md", why: "It shows every option with an example.", look: "Read the first example." },
    { path: "lib/made-up-by-the-model.js", why: "It sounds plausible.", look: "It does not exist." },
  ],
  words: [{ word: "Stream", meaning: "Data that arrives in small pieces." }],
  first: "Correct one broken link in the README.",
  unsure: null,
};

const open = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "*" };
const counted = (left: number) => ({ "x-ratelimit-limit": "60", "x-ratelimit-remaining": String(left), "x-ratelimit-reset": String(Math.round((NOW + 30 * 60 * 1000) / 1000)) });

/** Plays an AI provider that is busy the first time it is asked. */
export async function playGemini(page: Page): Promise<void> {
  let turns = 0;
  await page.route("https://generativelanguage.googleapis.com/**", (route) => {
    if (route.request().headers()["x-goog-api-key"] !== "a-made-up-key") return route.fulfill({ status: 400, headers: open, json: { error: { code: 400, message: "API key not valid", details: [{ reason: "API_KEY_INVALID" }] } } });
    if (route.request().method() === "GET") return route.fulfill({ headers: open, json: { models: [{ name: "models/gemini-3.5-flash-lite", displayName: "Gemini 3.5 Flash-Lite", supportedGenerationMethods: ["generateContent"] }] } });
    const answer = turns++ ? { candidates: [{ content: { parts: [{ text: JSON.stringify(guide) }] }, finishReason: "STOP" }] } : { error: { code: 503, message: "The model is overloaded.", status: "UNAVAILABLE" } };
    return route.fulfill({ headers: open, contentType: "text/event-stream", body: `data: ${JSON.stringify(answer)}\r\n\r\n` });
  });
}

/** Answers every request that leaves the site. Returns the list of addresses that GitHub was asked for. */
export async function playGitHub(page: Page, { isUsedUp = false } = {}): Promise<string[]> {
  const asked: string[] = [];
  await page.route(/^https:\/\//, async (route: Route) => {
    const { host, pathname } = new URL(route.request().url());
    const place = host + decodeURIComponent(pathname);
    if (host === "api.github.com") {
      asked.push(place);
      if (isUsedUp) return route.fulfill({ status: 403, headers: { ...open, ...counted(0) }, json: { message: "API rate limit exceeded" } });
    }
    const file = place.startsWith(`raw.githubusercontent.com/${REPO}/main/`) ? files[place.split("/main/")[1]] : undefined;
    if (file !== undefined) return route.fulfill({ headers: open, contentType: "text/plain", body: file });
    if (place in answers) return route.fulfill({ headers: { ...open, ...counted(60 - asked.length) }, json: answers[place] });
    return route.fulfill({ status: 404, headers: open, json: { message: "Not Found" } });
  });
  return asked;
}
