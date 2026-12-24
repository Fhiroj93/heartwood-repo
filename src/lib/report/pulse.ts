import type { Facts, Release } from "../facts";
import { daysBetween } from "../words";

/** Numbers about the life of the project: who works on it, how often, and whether people get answers. */

export interface Pulse {
  /** Null when there are no commits at all. */
  daysSinceWork: number | null;
  recentCommits: number;
  recentPeople: number;
  /** The smallest group of people who made half of the commits. */
  carriers: { names: string[]; commits: number; total: number; isLastYear: boolean };
  releases: { total: number; last: Release | null; daysSinceLast: number };
  /** Null when there are too few issues to say anything. */
  answers: { looked: number; answered: number; medianDays: number | null } | null;
  messages: { looked: number; clear: number; unclear: string[] };
}

const WEEK = 7 * 86400;
const UNCLEAR = /^(?:(?:minor|small|quick|some|more|final|last)?\s*(?:updates?|updated|fix(?:e[sd])?|bug ?fix(?:e[sd])?|changes?|edits?|tweaks?|clean ?up|refactor(?:ing)?|improvements?|typos?|stuff|misc|wip|tests?|temp|tmp|commit|done|save|new|init|hotfix|again|asdf\w*|test commit|oops|ok|yes|no)(?:\s+(?:again|code|files?|stuff|things?|readme(?:\.md)?|it|this|\d+))?|(?:final|last)(?:\s+(?:final|version|commit|one|try))*|update \S+|create \S+|delete \S+|rename \S+ to \S+|add files via upload|\W*|\d+|.{1,5})[.!\s]*$/i;

export function isClearMessage(message: string): boolean {
  const text = message
    .replace(/^\s*(?:[a-z]+(?:\([^)]*\))?!?:|\[[^\]]+\]|:\w+:|\p{Extended_Pictographic}+)\s*/iu, "")
    .replace(/\s*\(#\d+\)\s*$/, "")
    .trim();
  // "5.3.0" is the commit of a release, and "deps: qs@6.14" names what was updated.
  if (/^(?:release\s*)?v?\d+\.\d+\S*$/i.test(text) || /^[\w@/.-]+@\S*\d\S*$/.test(text)) return true;
  return !UNCLEAR.test(text) && text.split(/\s+/).length >= 2;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function readPulse(facts: Facts): Pulse {
  const { history, commits, issues, releases, takenAt } = facts;
  const now = Date.parse(takenAt) / 1000;
  const weekAt = (ago: number) => (now - ago * 86400 - history.firstWeek) / WEEK - 0.5;
  const newest = commits[0]?.at ?? null;
  const lastWeek = history.weeks.at(-1)?.[0];
  const lastWork = newest ?? (lastWeek === undefined ? null : new Date((history.firstWeek + (lastWeek + 0.5) * WEEK) * 1000).toISOString());
  const people = history.people.filter(({ isBot }) => !isBot);
  const since = (week: number) => people.map(({ name, weeks }) => ({ name, commits: weeks.reduce((sum, [at, count]) => (at >= week ? sum + count : sum), 0) })).filter((person) => person.commits > 0);
  const recent = since(weekAt(90));

  let isLastYear = true;
  let group = since(weekAt(365));
  if (group.reduce((sum, person) => sum + person.commits, 0) < 10) [group, isLastYear] = [since(-1), false];
  group.sort((a, b) => b.commits - a.commits);
  const total = group.reduce((sum, person) => sum + person.commits, 0);
  const names: string[] = [];
  let carried = 0;
  for (const person of group) {
    if (carried >= total / 2) break;
    names.push(person.name);
    carried += person.commits;
  }

  const finished = releases.filter(({ isPreview }) => !isPreview);
  const last = finished.at(-1) ?? null;

  // Issues of the last week had no fair chance to be answered yet.
  const old = issues.filter((issue) => !issue.isBot && daysBetween(issue.openedAt, takenAt) >= 7);
  const answered = old.filter(({ comments, closedAt }) => comments > 0 || closedAt).length;
  const days = old.flatMap(({ openedAt, closedAt }) => (closedAt ? [(Date.parse(closedAt) - Date.parse(openedAt)) / 86400000] : []));

  const written = commits.filter(({ isBot, message }) => !isBot && !/^(?:initial commit|first commit|merge\b|revert\b)/i.test(message));
  const unclear = written.filter(({ message }) => !isClearMessage(message)).map(({ message }) => message);
  return {
    daysSinceWork: lastWork ? daysBetween(lastWork, takenAt) : null,
    recentCommits: history.weeks.reduce((sum, [week, count]) => (week >= weekAt(90) ? sum + count : sum), 0),
    recentPeople: recent.length,
    carriers: { names, commits: carried, total, isLastYear },
    releases: { total: finished.length, last, daysSinceLast: last ? daysBetween(last.date, takenAt) : 0 },
    answers: old.length >= 5 ? { looked: old.length, answered, medianDays: median(days) } : null,
    messages: { looked: written.length, clear: written.length - unclear.length, unclear: [...new Set(unclear)].slice(0, 4) },
  };
}
