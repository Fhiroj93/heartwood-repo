import type { Rings } from "../rings/build";
import { MONTHS } from "../words";

/** The labels on the string from the middle to the bark: years, or months and days for a young tree. */
export interface AgeTag {
  text: string;
  /** Where it belongs, from 0 in the middle to 1 at the bark. */
  age: number;
}

interface Candidate extends AgeTag {
  /** A running number, so that every second or fifth one can be kept. */
  order: number;
}

function thin(candidates: Candidate[], steps: number[], most: number): AgeTag[] {
  const step = steps.find((size) => candidates.filter(({ order }) => order % size === 0).length <= most) ?? steps[steps.length - 1];
  return candidates.filter(({ order }) => order % step === 0).map(({ text, age }) => ({ text, age }));
}

export function ageTags({ list }: Rings, edges: ArrayLike<number>, most = 9): AgeTag[] {
  const dates = list.map(({ start }) => new Date(start * 1000));
  /** The rings where a new year, or a new month, begins. */
  const starts = (order: (date: Date) => number, text: (date: Date) => string) =>
    dates.flatMap((date, index): Candidate[] => (index > 0 && order(date) !== order(dates[index - 1]) ? [{ text: text(date), order: order(date), age: edges[index] }] : []));

  const years = starts((date) => date.getUTCFullYear(), (date) => String(date.getUTCFullYear()));
  if (years.length >= 3) return thin(years, [1, 2, 5, 10, 20], most);
  const short = (date: Date) => MONTHS[date.getUTCMonth()].slice(0, 3);
  const months = starts((date) => date.getUTCFullYear() * 12 + date.getUTCMonth(), (date) => (date.getUTCMonth() ? short(date) : `${short(date)} ${date.getUTCFullYear()}`));
  if (months.length >= 3) return thin(months, [1, 2, 3, 6], most);
  const days = dates.flatMap((date, index): Candidate[] => (index ? [{ text: `${date.getUTCDate()} ${short(date)}`, order: index, age: edges[index] }] : []));
  return thin(days, [1, 2, 4, 7, 14, 30], most);
}
