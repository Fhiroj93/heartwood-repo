import type { Facts, History, Release } from "../facts";
import { versionOf } from "../github/reduce";

export type Unit = "day" | "week" | "month" | "quarter" | "year";

/** One ring of the slice: what happened in one month, or quarter, or whatever fits the age of the project. */
export interface Ring {
  /** Seconds since 1970. The end is the start of the next ring. */
  start: number;
  end: number;
  commits: number;
  people: string[];
  added: number;
  removed: number;
  releases: Release[];
  /** 0 to 1. Above 0 when far more lines were removed than usual. */
  scar: number;
}

export interface Rings {
  unit: Unit;
  list: Ring[];
  /** Total number of commits we know about. */
  commits: number;
  /** Names of people, the most active first, with their commits in each ring. */
  people: { name: string; total: number; rings: Map<number, number> }[];
  /** 1: somebody worked here in the last 90 days. 0: nobody did for a year. */
  life: number;
  /** 0 to 1, how long the wood has been drying. 1 means three years without a commit. */
  dryness: number;
  lastWork: number;
}

const DAY = 86400;
const AVERAGE_MONTH = 30.44 * DAY;
const time = (iso: string) => Math.floor(Date.parse(iso) / 1000);

/** The first moment of the day, week, month, quarter or year that `at` falls in. */
function startOf(at: number, unit: Unit): number {
  const date = new Date(at * 1000);
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth()];
  if (unit === "day") return Math.floor(at / DAY) * DAY;
  if (unit === "week") return Math.floor((at + 4 * DAY) / (7 * DAY)) * 7 * DAY - 4 * DAY;
  return Date.UTC(year, unit === "year" ? 0 : unit === "quarter" ? month - (month % 3) : month) / 1000;
}

/** Few enough rings to tell them apart, enough of them to look like a tree. */
function pickUnit(from: number, to: number, hasEveryDay: boolean): Unit {
  const months = (to - from) / AVERAGE_MONTH;
  if (months > 27 * 12) return "year";
  if (months > 8 * 12) return "quarter";
  if (months >= 10) return "month";
  if (months >= 2 || !hasEveryDay) return "week";
  return "day";
}

interface Moment {
  at: number;
  commits: number;
  added: number;
  removed: number;
}

function moments(history: History): Moment[] {
  // A week is counted where its middle lies, so that it does not jump into the month before.
  return history.weeks.map(([week, commits, added, removed]) => ({ at: history.firstWeek + (week * 7 + 3.5) * DAY, commits, added, removed }));
}

function findScars(rings: Ring[]) {
  const busy = rings.map(({ removed }) => removed).filter((removed) => removed > 0).sort((a, b) => a - b);
  if (busy.length < 4) return;
  const usual = busy[Math.floor(busy.length / 2)];
  const deep = rings.filter(({ removed }) => removed >= 2000 && removed > usual * 6).sort((a, b) => b.removed - a.removed);
  for (const ring of deep.slice(0, 3)) ring.scar = 0.45 + 0.55 * (ring.removed / deep[0].removed);
}

export function buildRings(facts: Pick<Facts, "history" | "commits" | "releases" | "takenAt" | "repo">): Rings {
  const { history, commits, releases, repo } = facts;
  const now = time(facts.takenAt);
  const known = moments(history);
  const empty: Rings = { unit: "month", list: [], commits: 0, people: [], life: 0, dryness: 1, lastWork: 0 };
  if (!known.length) return empty;

  const newest = commits.length ? time(commits[0].at) : 0;
  const lastWork = Math.min(now, Math.max(newest, known[known.length - 1].at));
  const rest = (now - lastWork) / DAY;
  const first = commits.length && history.source === "all" && commits.length < 90 ? Math.min(known[0].at, time(commits[commits.length - 1].at)) : known[0].at;
  // A tree that stopped growing does not get new rings.
  const until = repo.isArchived || rest > 365 ? lastWork : now;
  const total = known.reduce((sum, { commits: count }) => sum + count, 0);
  const unit = pickUnit(first, until, commits.length >= total);

  const list: Ring[] = [];
  const last = startOf(until, unit);
  const step = { day: DAY, week: 7 * DAY, month: 32 * DAY, quarter: 95 * DAY, year: 367 * DAY }[unit];
  for (let start = startOf(first, unit); start <= last; ) {
    const end = startOf(start + step, unit);
    list.push({ start, end, commits: 0, people: [], added: 0, removed: 0, releases: [], scar: 0 });
    start = end;
  }
  const ringAt = (at: number) => {
    // The rings are in order, so a binary search is enough.
    let [low, high] = [0, list.length - 1];
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (list[middle].start <= at) low = middle;
      else high = middle - 1;
    }
    return Math.max(0, low);
  };

  const people = new Map<string, Map<number, number>>();
  const count = (name: string, isBot: boolean, ring: number, amount: number) => {
    if (isBot) return;
    const rings = people.get(name) ?? new Map<number, number>();
    rings.set(ring, (rings.get(ring) ?? 0) + amount);
    people.set(name, rings);
  };

  if (unit === "day") {
    for (const { at, who, isBot } of commits) {
      const ring = ringAt(time(at));
      list[ring].commits++;
      count(who, isBot, ring, 1);
    }
  } else {
    for (const { at, commits: amount, added, removed } of known) {
      const ring = list[ringAt(at)];
      ring.commits += amount;
      ring.added += added;
      ring.removed += removed;
    }
    for (const { name, isBot, weeks } of history.people) for (const [week, amount] of weeks) count(name, isBot, ringAt(history.firstWeek + (week * 7 + 3.5) * DAY), amount);
  }
  for (const [name, rings] of people) for (const ring of rings.keys()) list[ring].people.push(name);
  for (const release of releases) {
    const at = time(release.date);
    if (at >= list[0].start && at < list[list.length - 1].end) list[ringAt(at)].releases.push(release);
  }
  findScars(list);

  return {
    unit,
    list,
    commits: total,
    people: [...people].map(([name, rings]) => ({ name, rings, total: [...rings.values()].reduce((sum, amount) => sum + amount, 0) })).sort((a, b) => b.total - a.total),
    life: repo.isArchived ? 0 : rest <= 90 ? 1 : rest <= 365 ? 0.4 : 0,
    dryness: Math.min(1, Math.max(0, (rest - 180) / (3 * 365 - 180))),
    lastWork,
  };
}

/** A new main version is a big knot, a new feature version a small one. */
export function releaseSize({ tag, isPreview }: Release): "major" | "minor" | "patch" {
  const [major = 0, minor = 0, patch = 0] = versionOf(tag).split(/[.-]/).map((part) => Number.parseInt(part, 10) || 0);
  if (isPreview || patch > 0) return "patch";
  return minor === 0 && major > 0 ? "major" : "minor";
}
