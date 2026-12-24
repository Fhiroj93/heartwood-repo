import { versionOf } from "../github/reduce";
import { count, list, MONTHS, number } from "../words";
import { releaseSize, type Ring, type Rings, type Unit } from "./build";

/** Puts a ring into words. */

const UNIT_NAMES: Record<Unit, string> = { day: "day", week: "week", month: "month", quarter: "three months", year: "year" };

export function ringTitle({ start }: Ring, unit: Unit): string {
  const date = new Date(start * 1000);
  const [year, month, day] = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()];
  if (unit === "year") return String(year);
  if (unit === "quarter") return `${MONTHS[month]} to ${MONTHS[month + 2]} ${year}`;
  if (unit === "month") return `${MONTHS[month]} ${year}`;
  return `${unit === "week" ? "Week of " : ""}${day} ${MONTHS[month]} ${year}`;
}

function who(people: string[]): string {
  if (people.length === 0) return "";
  return people.length <= 2 ? ` by ${list(people)}` : ` by ${number(people.length)} people`;
}

/** The releases of a ring in one sentence. Main versions are worth a name, small repairs only a number. */
function releaseText(ring: Ring): string {
  const finished = ring.releases.filter(({ isPreview }) => !isPreview);
  const big = finished.filter((release) => releaseSize(release) === "major").map(({ tag }) => versionOf(tag));
  if (big.length) {
    const others = finished.length - big.length;
    return ` Version ${list(big.slice(0, 2))} came out${others > 0 ? `, and ${count(others, "smaller release")}` : ""}.`;
  }
  if (finished.length === 1) return ` Version ${versionOf(finished[0].tag)} came out.`;
  if (finished.length > 1) return ` ${count(finished.length, "release")} came out, the last one was ${versionOf(finished[finished.length - 1].tag)}.`;
  return ring.releases.length ? ` ${count(ring.releases.length, "preview release")} came out.` : "";
}

export function ringText(ring: Ring): string {
  const work = ring.commits ? `${count(ring.commits, "commit")}${who(ring.people)}.` : "No commits.";
  const scar = ring.scar ? ` ${number(ring.removed)} lines were taken out.` : "";
  return `${work}${releaseText(ring)}${scar}`;
}

/** A ring worth stopping at, and why. */
export interface Moment {
  ring: number;
  why: string;
}

/** The longest run of rings with much less work than usual. */
export function longestRest({ list: rings }: Rings): { from: number; to: number } | null {
  if (rings.length < 10) return null;
  const average = rings.reduce((sum, { commits }) => sum + commits, 0) / rings.length;
  let best: { from: number; to: number } | null = null;
  let from = -1;
  rings.forEach(({ commits }, index) => {
    if (commits <= average * 0.3) {
      if (from === -1) from = index;
      if (!best || index - from > best.to - best.from) best = { from, to: index };
    } else from = -1;
  });
  const found = best as { from: number; to: number } | null;
  return found && found.to - found.from >= 3 && found.to < rings.length - 1 ? found : null;
}

/** Four or five places that tell the life of the project, from the middle outwards. */
export function keyMoments(rings: Rings): Moment[] {
  const { list: all, unit, life } = rings;
  if (!all.length) return [];
  const found = new Map<number, string>();
  const add = (ring: number, why: string) => {
    // Two signs on neighbouring rings would say nearly the same.
    const isTaken = [...found.keys()].some((other) => Math.abs(other - ring) < Math.max(1, all.length * 0.05));
    if (!isTaken) found.set(ring, why);
  };
  add(0, "Here it began");
  add(all.length - 1, life > 0 ? "Growing right now" : "It stopped growing here");
  const busiest = all.reduce((best, ring, index) => (ring.commits > all[best].commits ? index : best), 0);
  add(busiest, `The busiest ${UNIT_NAMES[unit]}`);
  const rest = longestRest(rings);
  if (rest) {
    const later = all.slice(rest.to + 1).reduce((best, ring, index) => (ring.commits > all[best].commits ? rest.to + 1 + index : best), rest.to + 1);
    add(Math.round((rest.from + rest.to) / 2), "Thin rings, a quiet time");
    if (all[later].commits > 8 && later < all.length - 2) add(later, "New growth after the quiet years");
  }
  const newest = all.findLastIndex(({ releases }) => releases.some((release) => releaseSize(release) === "major"));
  if (newest > 0) add(newest, "A big release leaves a knot");
  const scar = all.findIndex((ring) => ring.scar === 1);
  if (scar > 0) add(scar, "A scar, a lot of code was taken out");
  return [...found].map(([ring, why]) => ({ ring, why })).sort((a, b) => a.ring - b.ring).slice(0, 6);
}

/** One sentence that describes the whole slice to somebody who cannot see it. */
export function describeSlice(name: string, rings: Rings): string {
  const { list: all, unit, commits, life, dryness } = rings;
  if (!all.length) return `There is no history to draw for ${name}.`;
  const years = [all[0], all[all.length - 1]].map(({ start }) => new Date(start * 1000).getUTCFullYear());
  const state = life === 1 ? "The outer layer is green, so it is growing." : dryness > 0.3 ? "The wood is dry and has cracks, because nobody has worked on it for a long time." : "It has been quiet for a while.";
  return `A tree slice of ${name} with ${count(all.length, "ring")}, one for each ${unit}, from ${years[0]}${years[1] === years[0] ? "" : ` to ${years[1]}`}. It stands for ${count(commits, "commit")}. ${state}`;
}
