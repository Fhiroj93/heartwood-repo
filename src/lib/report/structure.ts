import { FILES, FOLDERS } from "../../data/places";
import type { Facts } from "../facts";
import { NOT_THEIRS } from "../github/pick";
import { isCode, isTest, type Profile } from "./profile";

/** The folders of the project as a small tree, with an explanation for each one that has a well known name. */

export interface Branch {
  name: string;
  path: string;
  files: number;
  bytes: number;
  /** Null when the name says nothing to us. */
  meaning: string | null;
  branches: Branch[];
}

export interface Structure {
  branches: Branch[];
  /** Files at the top level that are worth knowing. */
  rootFiles: { name: string; meaning: string }[];
  /** Where to begin reading, and why. */
  start: { path: string; why: string }[];
  largest: [path: string, bytes: number][];
  files: number;
  folders: number;
}

const meaningOf = (name: string) => FOLDERS[name] ?? FOLDERS[name.toLowerCase()] ?? null;

function build(files: [string, number][]): { root: Branch; folders: number } {
  const root: Branch = { name: "", path: "", files: 0, bytes: 0, meaning: null, branches: [] };
  const known = new Map<string, Branch>([["", root]]);
  for (const [path, bytes] of files) {
    const parts = path.split("/");
    let branch = root;
    root.files++;
    root.bytes += bytes;
    for (let i = 1; i < parts.length; i++) {
      const folder = parts.slice(0, i).join("/");
      let next = known.get(folder);
      if (!next) {
        const name = parts[i - 1];
        next = { name, path: folder, files: 0, bytes: 0, meaning: meaningOf(name), branches: [] };
        known.set(folder, next);
        branch.branches.push(next);
      }
      next.files++;
      next.bytes += bytes;
      branch = next;
    }
  }
  return { root, folders: known.size - 1 };
}

/** Follows folders that only contain one other folder, so "src/main/java/com/example" becomes one step. */
function shorten(branch: Branch): Branch {
  let current = branch;
  while (current.branches.length === 1 && current.branches[0].files === current.files) {
    const [only] = current.branches;
    current = { ...only, name: `${current.name}/${only.name}`, meaning: only.meaning ?? current.meaning };
  }
  return current;
}

const largestFirst = (branches: Branch[], most: number) => [...branches].sort((a, b) => b.files - a.files || a.name.localeCompare(b.name)).slice(0, most);

function whereToStart(facts: Facts, { sources, kind }: Profile): Structure["start"] {
  const paths = new Set(facts.tree.files.map(([path]) => path));
  const start: Structure["start"] = [];
  const add = (path: string | undefined, why: string) => {
    if (path && paths.has(path) && !start.some((item) => item.path === path)) start.push({ path, why });
  };
  add([...paths].find((path) => /^readme/i.test(path)), "It says what the project is for.");
  const json = facts.files["package.json"];
  const entry = json && /"(?:main|module|source)"\s*:\s*"\.?\/?([^"]+)"/.exec(json)?.[1];
  if (entry) for (const path of [entry, `${entry}.js`, `${entry}/index.js`]) add(path, "package.json names it as the way in.");
  const doors: [RegExp, string][] = [
    [/^index\.[cm]?[jt]s$/, "The way into the package."],
    [/^(?:src|lib)\/index\.[cm]?[jt]sx?$/, "The way into the source code."],
    [/^(?:src\/)?(?:main|app|server)\.[cm]?[jt]sx?$/, "The program starts here."],
    [/^(?:src\/)?app\/page\.[jt]sx$/, "The first page of the site."],
    [/^(?:src\/)?pages\/index\.[jt]sx$/, "The first page of the site."],
    [/^src\/(?:main|App)\.(?:[jt]sx?|vue|svelte)$/, "The interface starts here."],
    [/^index\.html$/, "The first page a browser opens."],
    [/^(?:manage|app|main|run|server)\.py$/, "The program starts here."],
    [/^(?:src\/)?[\w-]+\/__init__\.py$/, "Everything the Python package offers is listed here."],
    [/^(?:src\/)?[\w-]+\/(?:app|main|cli|__main__)\.py$/, "The main part of the package."],
    [/^src\/(?:lib|main)\.rs$/, "The way into the Rust code."],
    [/^(?:cmd\/[\w-]+\/)?main\.go$/, "The program starts here."],
    [/^lib\/main\.dart$/, "The app starts here."],
    [/^lib\/[\w-]+\.(?:js|rb|php)$/, "One of the main files."],
  ];
  for (const [pattern, why] of doors) {
    if (start.length >= 4) break;
    const found = sources.map(([path]) => path).filter((path) => pattern.test(path));
    // When a pattern fits many files, the largest one is the most telling.
    const size = new Map(sources);
    add(found.sort((a, b) => (size.get(b) ?? 0) - (size.get(a) ?? 0))[0], why);
  }
  if (kind !== "documents" && kind !== "list") {
    const isFirst = (path: string) => Number(/hello|basic|simple|minimal|quick|start/i.test(path));
    const examples = [...paths].filter((path) => isCode(path) && /^examples?\/(?:[^/]+\/(?:index|main|app|server)|[^/]+)\.\w+$/.test(path));
    add(examples.sort((a, b) => isFirst(b) - isFirst(a) || a.localeCompare(b))[0], "A small example that shows it in use.");
  }
  return start.slice(0, 5);
}

export function readStructure(facts: Facts, profile: Profile): Structure {
  const { root, folders } = build(facts.tree.files);
  const visible = root.branches.map(shorten);
  // Two levels are enough to find the way. When most files live in one folder, more of its own folders are shown.
  const branches = largestFirst(visible, 11).map((branch) => ({ ...branch, branches: largestFirst(branch.branches.map(shorten), branch.files > root.files * 0.25 ? 6 : 3).map((twig) => ({ ...twig, branches: [] })) }));
  const rootFiles = facts.tree.files
    .filter(([path]) => !path.includes("/"))
    .flatMap(([name]) => {
      const meaning = FILES.find(([pattern]) => pattern.test(name.toLowerCase()) || pattern.test(name))?.[1];
      return meaning ? [{ name, meaning }] : [];
    })
    .slice(0, 16);
  const largest = facts.tree.files
    .filter(([path]) => isCode(path) && !isTest(path) && !NOT_THEIRS.test(path) && !/\.min\.|\.(?:css|html?|sql|ipynb)$/i.test(path))
    .sort(([, a], [, b]) => b - a)
    .slice(0, 5);
  return { branches, rootFiles, start: whereToStart(facts, profile), largest, files: root.files, folders };
}
