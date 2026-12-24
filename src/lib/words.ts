/** Small helpers for sentences made from data. */

/** "12,345". The browser's own formatter is made anew for every number, and a report has hundreds of them. */
export const number = (value: number) => String(Math.round(value)).replace(/\B(?=(?:\d{3})+$)/g, ",");

/** count(1, "commit") is "1 commit", count(3, "person", "people") is "3 people". */
export const count = (value: number, one: string, many = `${one}s`) => `${number(value)} ${value === 1 ? one : many}`;

/** "a", "a and b", "a, b and c" */
export function list(items: string[], last = "and"): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${last} ${items[items.length - 1]}`;
}

export const scoreWord = (score: number) => (score >= 90 ? "Excellent" : score >= 75 ? "Strong" : score >= 60 ? "Good" : score >= 40 ? "Needs care" : "Needs a lot of care");

/** Somebody else's words, without the little pictures and with exactly one sign at the end. */
export const quote = (text: string) => {
  const clean = text.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0f]+/gu, " ").replace(/\s+/g, " ").trim().replace(/[.\s]+$/, "");
  return `“${clean}${/[!?…]$/.test(clean) ? "" : "."}”`;
};

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "4 May 2021" from "2021-05-04" or a full time. Always in UTC, so that everybody sees the same date. */
export function showDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export const showMonth = (iso: string) => {
  const date = new Date(iso);
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
};

const DAY = 86400000;
export const daysBetween = (from: string, to: string) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / DAY));

/** "3 days", "5 weeks", "14 months", "6 years": the unit people would use in a conversation. */
export function duration(days: number): string {
  if (days < 1) return "less than a day";
  if (days < 21) return count(days, "day");
  if (days < 75) return count(days / 7, "week");
  if (days < 730) return count(days / 30.44, "month");
  return count(Math.floor(days / 365.25), "year");
}

/** "20 minutes", "2 hours": how people say how long a task takes. */
export const workTime = (minutes: number) => (minutes < 90 ? count(minutes, "minute") : `${Math.round(minutes / 30) / 2} hours`);

export const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export function size(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${number(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("en", { maximumFractionDigits: 1 })} MB`;
}
