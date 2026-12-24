/**
 * Just enough version arithmetic for the report: read a version, read the range a project asks for,
 * and say how far that range is behind the newest release.
 */

export interface Version {
  numbers: [major: number, minor: number, patch: number];
  /** "beta.1" in 2.0.0-beta.1. Empty for finished versions. */
  preview: string;
}

/** Everything from `min` up to `max`. A missing end is open. */
interface Span {
  min: Version | null;
  minIncluded: boolean;
  max: Version | null;
  maxIncluded: boolean;
}

export type Range = Span[];
export type Distance = "major" | "minor" | "patch";

const VERSION = /^\s*[v=]*\s*(\d{1,9})(?:\.(\d{1,9}))?(?:\.(\d{1,9}))?(?:\.\d+)*\s*(?:[-._]?((?:alpha|beta|preview|pre|next|canary|dev|post|rc|a|b|c)[\w.-]*|(?<=\d-)[\w.-]+))?(?:\+[\w.-]+)?\s*$/i;

export function readVersion(text: string): Version | null {
  const match = VERSION.exec(text.replace(/^\d+!/, ""));
  if (!match) return null;
  // "1.0.post1" is a repaired release, not a preview.
  const preview = match[4] && !/^post/i.test(match[4]) ? match[4].toLowerCase() : "";
  return { numbers: [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)], preview };
}

export function compare(a: Version, b: Version): number {
  for (let i = 0; i < 3; i++) if (a.numbers[i] !== b.numbers[i]) return a.numbers[i] - b.numbers[i];
  if (a.preview === b.preview) return 0;
  if (!a.preview) return 1;
  if (!b.preview) return -1;
  return a.preview.localeCompare(b.preview, "en", { numeric: true });
}

export const showVersion = ({ numbers, preview }: Version) => numbers.join(".") + (preview ? `-${preview}` : "");

const make = (major: number, minor = 0, patch = 0): Version => ({ numbers: [major, minor, patch], preview: "" });
const span = (min: Version | null, max: Version | null, minIncluded = true, maxIncluded = false): Span => ({ min, minIncluded, max, maxIncluded });

/** The part of both spans that they share, or null. */
function overlap(a: Span, b: Span): Span | null {
  const result = { ...a };
  if (b.min && (!a.min || compare(b.min, a.min) > 0 || (compare(b.min, a.min) === 0 && !b.minIncluded))) Object.assign(result, { min: b.min, minIncluded: b.minIncluded });
  if (b.max && (!a.max || compare(b.max, a.max) < 0 || (compare(b.max, a.max) === 0 && !b.maxIncluded))) Object.assign(result, { max: b.max, maxIncluded: b.maxIncluded });
  if (result.min && result.max) {
    const order = compare(result.min, result.max);
    if (order > 0 || (order === 0 && !(result.minIncluded && result.maxIncluded))) return null;
  }
  return result;
}

/** One condition such as ^1.2.3, ~=1.4, >=2 or 1.x */
function readCondition(text: string): Span | null {
  const match = /^(\^|~>|~=|~|===|==|>=|<=|!=|>|<|=)?\s*(.+)$/.exec(text.trim());
  if (!match) return null;
  const [, sign = "", rest] = match;
  if (/^[*xX]$/.test(rest) || rest === "latest") return span(null, null);

  // How many of the three numbers are really written: "1.x" has one, "1.2" has two.
  const written = rest.replace(/^[v=]+/, "").split(/[.\-+]/).findIndex((part) => !/^\d+$/.test(part));
  const parts = written === -1 ? Math.min(3, rest.split(".").length) : Math.min(3, written);
  const version = readVersion(rest.replace(/(\.[xX*])+(?=$|[^.\w])/, ""));
  if (!version || parts === 0) return null;
  const [major, minor, patch] = version.numbers;
  const after = parts === 1 ? make(major + 1) : parts === 2 ? make(major, minor + 1) : make(major, minor, patch + 1);

  switch (sign) {
    case "^":
      if (major > 0 || parts === 1) return span(version, make(major + 1));
      if (minor > 0 || parts === 2) return span(version, make(0, minor + 1));
      return span(version, make(0, 0, patch + 1));
    case "~":
      return span(version, parts === 1 ? make(major + 1) : make(major, minor + 1));
    case "~>":
    case "~=":
      return span(version, parts >= 3 ? make(major, minor + 1) : make(major + 1));
    case ">=":
      return span(version, null);
    case ">":
      return parts === 3 ? span(version, null, false) : span(after, null);
    case "<":
      return span(null, version);
    case "<=":
      return parts === 3 ? span(null, version, true, true) : span(null, after);
    case "!=":
      return span(null, null);
    default:
      return parts === 3 ? span(version, version, true, true) : span(version, after);
  }
}

/**
 * Reads the range notation of npm, PyPI, Cargo and Composer. Returns null for things that are not versions,
 * such as a git address or "workspace:*". In a Cargo file a plain "1.2" means "^1.2", which `plainMeansCaret` turns on.
 */
export function readRange(text: string, plainMeansCaret = false): Range | null {
  const clean = text.trim().replace(/^npm:(?:@[^/]+\/)?[^@]+@/, "");
  if (clean === "" || clean === "latest") return [span(null, null)];
  if (/^(?:workspace|catalog|file|link|portal|git|github|https?|patch|jsr)\b|[/]/.test(clean)) return null;
  const spans: Span[] = [];
  for (const option of clean.split("||")) {
    const between = /^\s*([\w.+-]+)\s+-\s+([\w.+-]+)\s*$/.exec(option);
    const joined = between ? `>=${between[1]} <=${between[2]}` : option;
    const conditions = joined
      .replace(/(\^|~>|~=|~|===|==|>=|<=|!=|>|<|=)\s+/g, "$1")
      .split(/[\s,]+/)
      .filter(Boolean);
    let result: Span | null = span(null, null);
    for (const condition of conditions) {
      const next = readCondition(plainMeansCaret && /^\d/.test(condition) ? `^${condition}` : condition);
      if (!next) return null;
      result = result && overlap(result, next);
    }
    if (result) spans.push(result);
  }
  return spans.length ? spans : null;
}

export const allows = (range: Range, version: Version) =>
  range.some(({ min, minIncluded, max, maxIncluded }) => {
    const low = min ? compare(version, min) : 1;
    const high = max ? compare(version, max) : -1;
    return (low > 0 || (low === 0 && minIncluded)) && (high < 0 || (high === 0 && maxIncluded));
  });

/** The oldest version the range accepts, or null when it accepts everything from the beginning. */
export function lowest(range: Range): Version | null {
  let result: Version | null = null;
  for (const { min } of range) {
    if (!min) return null;
    if (!result || compare(min, result) < 0) result = min;
  }
  return result;
}

/** The newest line the range can reach. For ^4.17.1 that is 4.17.1 itself, because the end, 5.0.0, is not included. */
function newestLine(range: Range): Version | null {
  let result: Version | null = null;
  for (const { min, max, maxIncluded } of range) {
    const candidate = max && maxIncluded ? max : min;
    if (candidate && (!result || compare(candidate, result) > 0)) result = candidate;
  }
  return result;
}

/** How far a range is behind the newest release. Null means the range already accepts it. */
export function behind(range: Range, latest: Version): { by: Distance; steps: number } | null {
  if (allows(range, latest)) return null;
  const from = newestLine(range);
  if (!from || compare(from, latest) >= 0) return null;
  const names: Distance[] = ["major", "minor", "patch"];
  const place = from.numbers.findIndex((number, index) => number !== latest.numbers[index]);
  // Below 1.0 a new minor version may break things, which is what "major" means everywhere else.
  if (place === 1 && latest.numbers[0] === 0) return { by: "major", steps: latest.numbers[1] - from.numbers[1] };
  return place === -1 ? null : { by: names[place], steps: latest.numbers[place] - from.numbers[place] };
}
