import type { Dependency, Facts } from "../facts";
import { NOT_THEIRS } from "../github/pick";
import { sameName } from "../packages/manifests";

/** What kind of project this is and how large. The report judges a first project by other rules than a famous one. */

export type Kind = "library" | "tool" | "app" | "project" | "template" | "course" | "list" | "documents" | "empty";
export type Size = "personal" | "team" | "public";

export interface Profile {
  kind: Kind;
  size: Size;
  /** The language with the most code, or null when there is no code. */
  language: string | null;
  /** The name under which it is published, when it is a package. */
  packageName: string | null;
  registry: "npm" | "PyPI" | null;
  manager: "npm" | "pnpm" | "yarn" | "bun" | "uv" | "poetry" | "pip" | null;
  /** Code files that people wrote, without tests. */
  sources: [path: string, bytes: number][];
  tests: string[];
  people: number;
  scripts: Record<string, string>;
}

const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|ipynb|rb|php|go|rs|java|kts?|swift|c|cc|cpp|cxx|h|hpp|cs|fs|scala|clj|cljs|ex|exs|erl|hs|ml|lua|r|jl|dart|pl|pm|sh|bash|ps1|sql|sol|zig|nim|elm|m|mm|vb|groovy|coffee|html?|css|s[ac]ss|less)$/i;
const TEST = /(?:^|\/)(?:tests?|__tests__|specs?|e2e|cypress|testing)\/|(?:[._-](?:test|spec|e2e|cy))\.\w+$|(?:^|\/)test_[\w-]+\.py$|_test\.(?:go|py|rb|exs|dart|cc|cpp)$|Tests?\.(?:java|kt|cs|swift)$/i;
const MADE_BY_MACHINE = /\.min\.(?:js|css)$|(?:^|\/)(?:[\w-]*bundle[\w-]*\.js|\w+\.generated\.\w+)$|\.d\.ts$/i;

export const isCode = (path: string) => CODE.test(path);
export const isTest = (path: string) => TEST.test(path);

export function readScripts(files: Record<string, string>): Record<string, string> {
  try {
    const { scripts } = JSON.parse(files["package.json"] ?? "{}") as { scripts?: unknown };
    return typeof scripts === "object" && scripts !== null ? Object.fromEntries(Object.entries(scripts).filter((entry): entry is [string, string] => typeof entry[1] === "string")) : {};
  } catch {
    return {};
  }
}

export const uses = (dependencies: Dependency[], ...names: string[]) => dependencies.some(({ name }) => names.some((wanted) => name === wanted || sameName(name) === wanted));

function findKind(facts: Facts, codeFiles: number, scripts: Record<string, string>): Kind {
  const { repo, tree, files, dependencies } = facts;
  if (!tree.files.length) return facts.gaps.some((gap) => gap.includes("list of files")) ? "project" : "empty";
  const words = `${repo.name} ${repo.topics.join(" ")}`.toLowerCase();
  if (/\bawesome\b|\bcurated-list\b/.test(words)) return "list";
  const pages = tree.files.filter(([path]) => /\.(?:mdx?|rst|adoc|txt|pdf|tex)$/i.test(path)).length;
  if (codeFiles === 0 || (codeFiles < 4 && pages > codeFiles * 6)) return "documents";
  if (/\b(?:course|curriculum|tutorials?|lessons?|bootcamp|workshop|exercises|learn(?:ing)?|days-of|for-beginners)\b/.test(words)) return "course";
  if (repo.isTemplate || /\b(?:template|boilerplate|starter)\b/.test(words)) return "template";

  const text = files["package.json"];
  if (text) {
    const isPrivate = /"private"\s*:\s*true/.test(text);
    const hasBin = /"bin"\s*:/.test(text);
    const hasEntry = /"(?:main|exports|module|types)"\s*:/.test(text);
    if (hasBin && !hasEntry) return "tool";
    if (facts.published) return "library";
    // "npm init" writes a version and a main file into every project, so these two prove nothing.
    if (!isPrivate && /"(?:exports|types|files|publishConfig)"\s*:/.test(text)) return "library";
    // A workspace is private itself, but the packages inside are for everybody.
    if (Object.entries(files).some(([path, inner]) => /^packages\/[^/]+\/package\.json$/.test(path) && /"version"\s*:/.test(inner) && !/"private"\s*:\s*true/.test(inner))) return "library";
    return scripts.start || scripts.dev || uses(dependencies, "next", "react", "vue", "svelte", "@angular/core", "vite", "nuxt", "astro", "electron", "expo", "express", "fastify", "koa", "hono", "@nestjs/core") ? "app" : "project";
  }
  const python = files["pyproject.toml"];
  if (facts.published || (python && /^\[build-system\]/m.test(python)) || tree.files.some(([path]) => path === "setup.py")) {
    return python && /^\[(?:project|tool\.poetry)\.scripts\]/m.test(python) && /\b(?:cli|command.?line|terminal)\b/i.test(`${repo.description} ${words}`) ? "tool" : "library";
  }
  const cargo = files["Cargo.toml"];
  if (cargo) return tree.files.some(([path]) => path === "src/lib.rs") ? "library" : "tool";
  if (tree.files.some(([path]) => /^(?:manage\.py|index\.html|app\.py|main\.py|Dockerfile|pubspec\.yaml|artisan)$/.test(path))) return "app";
  return "project";
}

export function readProfile(facts: Facts): Profile {
  const { repo, tree, files, history } = facts;
  const own = tree.files.filter(([path]) => isCode(path) && !NOT_THEIRS.test(path) && !MADE_BY_MACHINE.test(path));
  const tests = own.filter(([path]) => isTest(path)).map(([path]) => path);
  const sources = own.filter(([path]) => !isTest(path));
  const scripts = readScripts(files);
  const people = history.people.filter(({ isBot }) => !isBot).length;
  const has = (name: string) => tree.files.some(([path]) => path === name || path.endsWith(`/${name}`));
  const npm = files["package.json"];
  const python = files["pyproject.toml"];
  const kind = findKind(facts, own.length, scripts);
  const top = Object.entries(facts.languages).sort(([, a], [, b]) => b - a)[0];

  return {
    kind,
    size: people <= 3 && repo.stars < 100 ? "personal" : repo.stars >= 1000 || people >= 20 ? "public" : "team",
    language: top?.[0] ?? null,
    packageName: facts.published?.name ?? null,
    registry: npm ? "npm" : python || has("requirements.txt") || has("setup.py") ? "PyPI" : null,
    manager: npm
      ? has("pnpm-lock.yaml") ? "pnpm" : has("yarn.lock") ? "yarn" : has("bun.lock") || has("bun.lockb") ? "bun" : "npm"
      : has("uv.lock") ? "uv" : has("poetry.lock") ? "poetry" : python || has("requirements.txt") || has("setup.py") ? "pip" : null,
    sources,
    tests,
    people,
    scripts,
  };
}
