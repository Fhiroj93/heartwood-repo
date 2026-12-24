import type { Commit, Facts, History, Issue, Person, Release, RepoFacts, TreeFacts } from "../facts";

/** Turns GitHub's answers into our own, much smaller facts. No network in here, so it is easy to test. */

export const WEEK = 7 * 24 * 60 * 60;
const day = (iso: string) => iso.slice(0, 10);
const seconds = (iso: string) => Math.floor(Date.parse(iso) / 1000);

interface Account {
  login: string;
  type?: string;
}

export interface RawRepo {
  name: string;
  owner: Account;
  description: string | null;
  homepage: string | null;
  topics?: string[];
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  license: { spdx_id: string | null; name: string } | null;
  created_at: string;
  pushed_at: string;
  size: number;
  default_branch: string;
  archived: boolean;
  is_template?: boolean;
  fork: boolean;
  parent?: { full_name: string };
  has_issues: boolean;
}

export interface RawContributor {
  author: Account | null;
  total: number;
  weeks: { w: number; a: number; d: number; c: number }[];
}

export interface RawCommit {
  sha: string;
  author: Account | null;
  commit: { message: string; author: { name: string; date: string } | null };
  parents?: unknown[];
}

export interface RawIssue {
  user: Account | null;
  author_association: string;
  created_at: string;
  closed_at: string | null;
  comments: number;
  pull_request?: unknown;
}

export interface RawRelease {
  tag_name: string;
  published_at: string | null;
  created_at: string;
  prerelease: boolean;
  draft?: boolean;
}

export interface RawTree {
  tree: { path: string; type: string; size?: number }[];
  truncated: boolean;
}

/** Programs that commit. They do useful work, but they are not people. AI helpers have ordinary accounts, so they are named here. */
export function isBotName(name: string, type?: string): boolean {
  return type === "Bot" || /\[bot\]$|(?:^|[-_ ])(?:bot|robot)(?:$|[-_ \d])|^(?:claude|copilot|copilot-swe-agent|cursoragent|devin-ai-integration|google-labs-jules)$|^(?:dependabot|renovate|greenkeeper|snyk|semantic-release|github-actions|web-flow|pre-commit-ci|codecov|imgbot|allcontributors)/i.test(name);
}

export function repoFacts(raw: RawRepo): RepoFacts {
  const licence = raw.license?.spdx_id;
  return {
    owner: raw.owner.login,
    name: raw.name,
    description: raw.description?.trim() ?? "",
    homepage: raw.homepage?.trim() ?? "",
    topics: raw.topics ?? [],
    stars: raw.stargazers_count,
    forks: raw.forks_count,
    openIssues: raw.open_issues_count,
    // NOASSERTION means: there is a licence file, but GitHub does not recognise the text.
    licence: licence === "NOASSERTION" ? "Other" : (licence ?? null),
    createdAt: day(raw.created_at),
    pushedAt: day(raw.pushed_at ?? raw.created_at),
    sizeKb: raw.size,
    branch: raw.default_branch,
    isArchived: raw.archived,
    isTemplate: Boolean(raw.is_template),
    forkOf: raw.fork ? (raw.parent?.full_name ?? "another repository") : null,
    ownedByTeam: raw.owner.type === "Organization",
    hasIssues: raw.has_issues,
  };
}

export function historyFromContributors(raw: RawContributor[]): History {
  const starts = raw.flatMap(({ weeks }) => (weeks.length ? [weeks[0].w] : []));
  const firstWeek = starts.length ? Math.min(...starts) : 0;
  const totals = new Map<number, [number, number, number]>();
  const people: Person[] = [];
  for (const { author, weeks } of raw) {
    const name = author?.login ?? "someone without a GitHub account";
    const active: Person["weeks"] = [];
    for (const { w, a, d, c } of weeks) {
      if (!c) continue;
      const week = Math.round((w - firstWeek) / WEEK);
      active.push([week, c]);
      const total = totals.get(week) ?? [0, 0, 0];
      totals.set(week, [total[0] + c, total[1] + a, total[2] + d]);
    }
    if (active.length) people.push({ name, isBot: isBotName(name, author?.type), weeks: active });
  }
  const weeks = [...totals].sort(([a], [b]) => a - b).map(([week, [commits, added, removed]]): History["weeks"][number] => [week, commits, added, removed]);
  people.sort((a, b) => sum(b) - sum(a));
  return { source: weeks.length ? "all" : "none", firstWeek, weeks, people, hasLines: weeks.some(([, , added, removed]) => added + removed > 0) };
}

const sum = (person: Person) => person.weeks.reduce((total, [, commits]) => total + commits, 0);

export function historyFromActivity(raw: { week: number; total: number }[]): History {
  const firstWeek = raw[0]?.week ?? 0;
  const weeks = raw.filter(({ total }) => total > 0).map(({ week, total }): History["weeks"][number] => [Math.round((week - firstWeek) / WEEK), total, 0, 0]);
  return { source: weeks.length ? "year" : "none", firstWeek, weeks, people: [], hasLines: false };
}

/** Works for small projects, where the newest 100 commits are all there is. */
export function historyFromCommits(commits: Commit[], isComplete: boolean): History {
  if (!commits.length) return { source: "none", firstWeek: 0, weeks: [], people: [], hasLines: false };
  const times = commits.map(({ at }) => seconds(at));
  const first = Math.min(...times);
  // GitHub's weeks start on Sunday. 1 January 1970 was a Thursday.
  const firstWeek = Math.floor((first + 4 * 86400) / WEEK) * WEEK - 4 * 86400;
  const totals = new Map<number, number>();
  const people = new Map<string, { isBot: boolean; weeks: Map<number, number> }>();
  commits.forEach(({ who, isBot }, index) => {
    const week = Math.floor((times[index] - firstWeek) / WEEK);
    totals.set(week, (totals.get(week) ?? 0) + 1);
    const person = people.get(who) ?? { isBot, weeks: new Map<number, number>() };
    person.weeks.set(week, (person.weeks.get(week) ?? 0) + 1);
    people.set(who, person);
  });
  const inOrder = (map: Map<number, number>) => [...map].sort(([a], [b]) => a - b);
  return {
    source: isComplete ? "all" : "recent",
    firstWeek,
    weeks: inOrder(totals).map(([week, count]) => [week, count, 0, 0]),
    people: [...people].map(([name, { isBot, weeks }]) => ({ name, isBot, weeks: inOrder(weeks) })).sort((a, b) => sum(b) - sum(a)),
    hasLines: false,
  };
}

/** Merges are left out, the same way GitHub leaves them out of its own graphs. */
export function commitFacts(raw: RawCommit[]): Commit[] {
  return raw
    .filter(({ commit, parents }) => commit.author && (parents?.length ?? 1) < 2)
    .map(({ sha, author, commit }) => {
      const who = author?.login ?? commit.author?.name ?? "someone";
      return { id: sha.slice(0, 7), message: commit.message.split("\n", 1)[0].slice(0, 140), at: commit.author?.date ?? "", who, isBot: isBotName(who, author?.type) };
    });
}

export function issueFacts(raw: RawIssue[]): Issue[] {
  return raw.map((issue) => ({
    isPull: Boolean(issue.pull_request),
    isBot: isBotName(issue.user?.login ?? "", issue.user?.type),
    byTeam: ["OWNER", "MEMBER", "COLLABORATOR"].includes(issue.author_association),
    openedAt: issue.created_at,
    closedAt: issue.closed_at,
    comments: issue.comments,
  }));
}

export function treeFacts(raw: RawTree): TreeFacts {
  return {
    files: raw.tree.filter(({ type }) => type === "blob").map(({ path, size }) => [path, size ?? 0]),
    submodules: raw.tree.filter(({ type }) => type === "commit").map(({ path }) => path),
    isCut: raw.truncated,
  };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DATE = new RegExp(
  `(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})|(${MONTHS.join("|")})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})|(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTHS.join("|")})[a-z]*\\.?,?\\s+(\\d{4})`,
  "i",
);
const TITLE = /^\s{0,3}(?:#{1,4}\s*)?(?:\*\*)?(?:(?:version|release)\s+)?\[?v?(\d{1,4}\.\d{1,4}(?:\.\d{1,5})?(?:[-.]?(?:alpha|beta|preview|pre|next|rc|a|b)[\w.]*)?)\]?/i;

function readDate(text: string): string | null {
  const match = DATE.exec(text);
  if (!match) return null;
  const month = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  const [year, monthNumber, dayNumber] = match[1]
    ? [Number(match[1]), Number(match[2]), Number(match[3])]
    : match[4]
      ? [Number(match[6]), month(match[4]), Number(match[5])]
      : [Number(match[9]), month(match[8]), Number(match[7])];
  if (year < 1985 || year > 2100 || monthNumber < 1 || monthNumber > 12 || dayNumber < 1 || dayNumber > 31) return null;
  return `${year}-${String(monthNumber).padStart(2, "0")}-${String(dayNumber).padStart(2, "0")}`;
}

/**
 * The releases page often starts years after the project did, and many projects never use it.
 * Their changelog knows the older dates: "4.0.0 / 2014-04-09", "## [1.2.0] - 2020-01-31" or "Released 2010-04-16".
 */
export function releasesFromChangelog(text: string): Release[] {
  const lines = text.slice(0, 600_000).split(/\r?\n/);
  const found = new Map<string, Release>();
  lines.forEach((line, index) => {
    const match = TITLE.exec(line);
    if (!match) return;
    const rest = line.slice(match[0].length);
    const date = readDate(rest) ?? (rest.length < 30 ? lines.slice(index + 1, index + 5).map((next) => (/^\W*(?:released|release date|date)?\W*(?:on\s)?/i.test(next) && next.length < 90 ? readDate(next) : null)).find(Boolean) : null);
    if (date && !found.has(match[1])) found.set(match[1], { tag: match[1], date, isPreview: /[a-z]/i.test(match[1]) });
  });
  return [...found.values()];
}

/** The version inside a tag: "v4.1.0", "release-2.0" and "@scope/name@1.2.3" all have one. */
export const versionOf = (tag: string) => /(\d+\.\d+(?:\.\d+)?(?:[-.]?(?:alpha|beta|preview|pre|next|rc|a|b)[\w.]*)?)(?:[^\d]*)$/i.exec(tag)?.[1] ?? tag.replace(/^v/i, "");

/** The list of deps.dev, which knows when each version of a published package came out. */
export interface RawPublished {
  versions?: { versionKey: { version: string }; publishedAt?: string }[];
}

const isPreviewName = (name: string) => /\d[-.]?(?:alpha|beta|rc|preview|pre|next|canary|dev|a\d|b\d)/i.test(name);

/**
 * GitHub only sends the newest 100 releases, and many projects publish without telling GitHub.
 * So three lists are put together: the package registry, the changelog and GitHub, which has the last word.
 */
export function releaseFacts(raw: RawRelease[], changelog = "", published: RawPublished = {}): Release[] {
  const releases = new Map<string, Release>();
  for (const { versionKey, publishedAt } of published.versions ?? []) {
    if (publishedAt) releases.set(versionKey.version, { tag: versionKey.version, date: day(publishedAt), isPreview: isPreviewName(versionKey.version) });
  }
  for (const release of releasesFromChangelog(changelog)) if (!releases.has(release.tag)) releases.set(release.tag, release);
  for (const release of raw) {
    if (release.draft) continue;
    releases.set(release.tag_name.includes("@") ? release.tag_name : versionOf(release.tag_name), {
      tag: release.tag_name,
      date: day(release.published_at ?? release.created_at),
      isPreview: release.prerelease || isPreviewName(release.tag_name),
    });
  }
  return [...releases.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export const noHistory: Facts["history"] = { source: "none", firstWeek: 0, weeks: [], people: [], hasLines: false };
