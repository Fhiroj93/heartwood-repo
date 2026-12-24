import { readFileSync } from "node:fs";
import type { Facts } from "@/lib/facts";
import { commitFacts, historyFromCommits, repoFacts, type RawCommit } from "@/lib/github/reduce";
import { readDependencies } from "@/lib/github/collect";

export const example = (name: "express" | "flask" | "request") => JSON.parse(readFileSync(new URL(`../public/examples/${name}.json`, import.meta.url), "utf8")) as Facts;

export const rawRepo = {
  name: "todo-app",
  owner: { login: "maya-example", type: "User" },
  description: null,
  homepage: null,
  created_at: "2026-10-01T10:00:00Z",
  pushed_at: "2026-12-10T10:00:00Z",
  stargazers_count: 1,
  forks_count: 0,
  subscribers_count: 1,
  open_issues_count: 0,
  archived: false,
  fork: false,
  is_template: false,
  topics: [],
  license: null,
  default_branch: "main",
  size: 900,
  has_issues: true,
};

export const rawCommit = (message: string, date: string, login = "maya-example"): RawCommit => ({ sha: "0123456789abcdef", author: { login, type: "User" }, commit: { message, author: { name: login, date } } }) as RawCommit;

/** A first project as students really have it: no licence, a public .env, node_modules inside and commits called "fix". */
export function student(change: Partial<Facts> = {}, files: Record<string, string> = {}): Facts {
  const commits = commitFacts([
    rawCommit("fix", "2026-12-10T10:00:00Z"),
    rawCommit("update", "2026-12-02T10:00:00Z"),
    rawCommit("Add a button that deletes finished tasks", "2026-11-20T10:00:00Z"),
    rawCommit("final final", "2026-11-02T10:00:00Z"),
    rawCommit("first commit", "2026-10-01T10:00:00Z"),
  ]);
  const texts: Record<string, string> = {
    "README.md": "# todo-app\n",
    "package.json": JSON.stringify({ name: "todo-app", version: "1.0.0", main: "index.js", scripts: { start: "node index.js" }, dependencies: { express: "4.17.1", lodash: "^4.17.15" } }),
    ...files,
  };
  const paths = ["README.md", "package.json", "index.js", "style.css", ".env", "node_modules/express/index.js", "public/app.js", ...Object.keys(files)];
  return {
    takenAt: "2026-12-24T08:00:00.000Z",
    repo: repoFacts(rawRepo as never),
    languages: { JavaScript: 9000, CSS: 1000 },
    history: historyFromCommits(commits, true),
    tree: { files: [...new Set(paths)].map((path) => [path, 1200]), submodules: [], isCut: false },
    releases: [],
    commits,
    issues: [],
    files: texts,
    dependencies: readDependencies(texts, ["package.json"], {}),
    published: null,
    packages: { "npm:express": { latest: "5.3.0", licence: "MIT", retired: null }, "npm:lodash": { latest: "4.18.1", licence: "MIT", retired: null } },
    advisories: [{ id: "GHSA-test", registry: "npm", name: "express", version: "4.17.1", summary: "Made up for this test", severity: "high", fixedIn: "4.20.0" }],
    gaps: [],
    ...change,
  };
}
