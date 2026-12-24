import { longestRest } from "../rings/story";
import { count, number } from "../words";
import { distanceAt, type Wood } from "./grow";

/** The figure on the start page: a thin rod drilled from the pith to the bark, with a note at each thing worth knowing. */
export interface CoreNote {
  title: string;
  text: string;
  /** Where on the rod, from 0 at the pith to 1 at its end. */
  at: number;
}

/** The rod runs a little further than the bark. */
export const CORE_REACH = 1.1;

/** Drills through the largest knot, so that there is one to see. */
export function coreAngle({ knots }: Wood): number {
  const middle = knots.filter(({ age }) => age > 0.3 && age < 0.8);
  return [...(middle.length ? middle : knots)].sort((a, b) => b.size - a.size)[0]?.angle ?? 0;
}

export function coreNotes(wood: Wood): CoreNote[] {
  const { rings, edges, knots } = wood;
  const { list } = rings;
  if (!list.length) return [];
  const angle = coreAngle(wood);
  const end = distanceAt(wood, angle, 1) * CORE_REACH;
  const placeOf = (age: number) => distanceAt(wood, angle, age) / end;
  const middleOf = (ring: number) => (edges[ring] + edges[ring + 1]) / 2;
  const notes: CoreNote[] = [{ title: "The middle", text: "The first commit. Everything grew around it.", at: placeOf(0.004) }];

  const busiest = list.reduce((best, ring, index) => (ring.commits > list[best].commits ? index : best), 0);
  notes.push({ title: "A wide ring", text: `A busy time. This one has ${count(list[busiest].commits, "commit")}.`, at: placeOf(middleOf(busiest)) });
  const knot = knots.find((item) => item.angle === angle);
  if (knot) notes.push({ title: "A knot", text: `A release. This is version ${knot.label}.`, at: placeOf(knot.age) });
  const rest = longestRest(rings);
  if (rest) {
    const quiet = list.slice(rest.from, rest.to + 1).reduce((sum, { commits }) => sum + commits, 0);
    notes.push({ title: "Thin, dark rings", text: `A quiet time. These ${rest.to - rest.from + 1} rings have ${number(quiet)} commits together.`, at: placeOf(middleOf(Math.round((rest.from + rest.to) / 2))) });
  }
  if (rings.life > 0) notes.push({ title: "The green layer", text: "Only the outside of a tree is alive. It is green while people still work on the project.", at: placeOf(0.995) });
  return notes.sort((a, b) => a.at - b.at);
}

/** Moves places apart until the texts have room, and keeps them inside the figure. */
export function spread(places: number[], gap: number, from: number, to: number): number[] {
  const result = [...places];
  for (let i = 0; i < result.length; i++) result[i] = Math.max(result[i], i ? result[i - 1] + gap : from);
  for (let i = result.length - 1; i >= 0; i--) result[i] = Math.min(result[i], i < result.length - 1 ? result[i + 1] - gap : to);
  return result;
}
