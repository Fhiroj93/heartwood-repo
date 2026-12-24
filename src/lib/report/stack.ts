import { TECH, type TechKind } from "../../data/tech";
import type { Facts } from "../facts";
import { NOT_THEIRS, ONLY_FOR_TESTS } from "../github/pick";
import { sameName } from "../packages/manifests";

/** Which technologies the project uses, and how we know. */

export interface StackItem {
  name: string;
  kind: TechKind;
  what: string;
  /** For example: "react in package.json" */
  evidence: string;
}

export interface Language {
  name: string;
  share: number;
}

export function findStack({ dependencies, tree }: Pick<Facts, "dependencies" | "tree">): StackItem[] {
  const byName = new Map(dependencies.map((item) => [item.registry === "PyPI" ? sameName(item.name) : item.name, item]));
  const paths = tree.files.map(([path]) => path).filter((path) => !NOT_THEIRS.test(path) && !ONLY_FOR_TESTS.test(path));
  return TECH.flatMap(({ name, kind, what, packages = [], files }) => {
    const used = packages.map((item) => byName.get(item)).find(Boolean);
    if (used) return [{ name, kind, what, evidence: `${used.name} in ${used.file}` }];
    const path = files && paths.find((item) => files.test(item));
    return path ? [{ name, kind, what, evidence: path }] : [];
  });
}

/** Languages with at least one percent of the code. The rest is added up. */
export function findLanguages(bytes: Record<string, number>): Language[] {
  const all = Object.entries(bytes).sort(([, a], [, b]) => b - a);
  const total = all.reduce((sum, [, size]) => sum + size, 0);
  if (!total) return [];
  const large = all.filter(([, size], index) => size / total >= 0.01 && index < 6);
  const rest = total - large.reduce((sum, [, size]) => sum + size, 0);
  return [...large.map(([name, size]) => ({ name, share: size / total })), ...(rest / total >= 0.005 ? [{ name: "Other", share: rest / total }] : [])];
}
