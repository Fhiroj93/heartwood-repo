import type { Advisory, Dependency, Facts, PackageFacts, Severity } from "../facts";
import { packageKey, usedVersion } from "../packages/registries";
import { allows, behind, readRange, readVersion, type Distance } from "../versions";
import type { Kind } from "./profile";

/** Puts together what we know about each package that the project uses. */

export interface PackageRow {
  key: string;
  item: Dependency;
  /** Version in the lock file, or the oldest one that is allowed. */
  version: string | null;
  facts: PackageFacts | null;
  behind: { by: Distance; steps: number } | null;
  /** With "fixIsAllowed", somebody who installs the project today already gets the repaired version. */
  advisories: (Advisory & { fixIsAllowed: boolean })[];
  /** Why the licence may be a problem. */
  licenceNote: string | null;
}

const ORDER: Record<Severity, number> = { critical: 0, high: 1, medium: 2, unknown: 3, low: 4 };
export const worst = (list: { severity: Severity }[]) => [...list].sort((a, b) => ORDER[a.severity] - ORDER[b.severity])[0]?.severity ?? null;

const FREE = /^(?:MIT|Apache|BSD|ISC|Unlicense|0BSD|Zlib)/i;

export function licenceNote(own: string | null, licence: string | null, item: Dependency): string | null {
  if (!own || !licence || item.use === "develop" || !FREE.test(own)) return null;
  // "MIT OR GPL-3.0" lets you choose, so there is no problem.
  if (/\bOR\b/i.test(licence) && FREE.test(licence.replace(/^\(/, ""))) return null;
  if (/AGPL|GNU Affero/i.test(licence)) return `${licence} asks you to share your own code too, even when people only use it over the internet. That does not fit well with ${own}.`;
  if (/^\(?(?:GPL|GNU General Public)/i.test(licence)) return `${licence} asks you to share your own code under the same licence. That does not fit well with ${own}.`;
  return null;
}

export function readPackages(facts: Facts, kind: Kind): PackageRow[] {
  const rows = new Map<string, PackageRow>();
  for (const item of facts.dependencies) {
    const key = packageKey(item);
    const known = rows.get(key);
    // The same package in several folders of one repository is one row. Being needed to run counts more.
    if (known && !(known.item.use === "develop" && item.use !== "develop")) continue;
    const info = facts.packages[key] ?? null;
    const range = readRange(item.wanted, item.registry === "crates.io");
    const latest = info?.latest ? readVersion(info.latest) : null;
    const version = usedVersion(item);
    rows.set(key, {
      key,
      item,
      version,
      facts: info,
      behind: range && latest ? behind(range, latest) : null,
      advisories: facts.advisories
        .filter((advisory) => packageKey(advisory) === key && advisory.version === version)
        .map((advisory) => {
          const fixed = advisory.fixedIn ? readVersion(advisory.fixedIn) : null;
          // The lock file of a library is only for the people who work on it. Everybody else gets what the range allows.
          return { ...advisory, fixIsAllowed: (!item.locked || kind === "library") && Boolean(range && fixed && allows(range, fixed)) };
        })
        .sort((a, b) => ORDER[a.severity] - ORDER[b.severity]),
      licenceNote: licenceNote(facts.repo.licence, info?.licence ?? null, item),
    });
  }
  const weight = ({ advisories, facts: info, behind: gap, item }: PackageRow) =>
    (advisories.some(({ fixIsAllowed }) => !fixIsAllowed) ? 100 - 10 * ORDER[worst(advisories) ?? "low"] : advisories.length ? 12 : 0) + (info?.retired ? 40 : 0) + (gap?.by === "major" ? 14 + Math.min(6, gap.steps) : gap ? 5 : 0) + (item.use === "develop" ? 0 : 8);
  return [...rows.values()].sort((a, b) => weight(b) - weight(a) || a.item.name.localeCompare(b.item.name));
}
