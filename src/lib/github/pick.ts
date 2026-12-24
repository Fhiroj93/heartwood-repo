import type { TreeFacts } from "../facts";
import { isManifest, LOCK_FILES } from "../packages/manifests";

/** Chooses which files are worth opening. Reading files is free, but nobody wants to wait for hundreds of them. */

const depth = (path: string) => path.split("/").length;
const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
/** Folders with code from other people, or made by a machine. */
export const NOT_THEIRS = /(?:^|\/)(?:node_modules|bower_components|vendor|third_party|site-packages|venv|\.venv|env\/lib|dist|build|out|target|coverage|\.next|__pycache__|Pods)\//i;
export const ONLY_FOR_TESTS = /(?:^|\/)(?:tests?|__tests__|spec|fixtures?|examples?|samples?|demos?|docs?|benchmarks?|e2e|mocks?|templates?)\//i;

export const isReadme = (path: string) => /^(?:docs\/|\.github\/)?readme(?:\.(?:md|markdown|mdx|rst|txt|adoc|asciidoc|org))?$/i.test(path);
export const isChangelog = (path: string) => /^(?:docs\/)?(?:changelog|changes|history|news|releases?)(?:\.(?:md|rst|txt))?$/i.test(path);

/** A link to another file arrives as text with the path it points to. Returns that path when the file exists. */
export function linkTarget(path: string, text: string, { files }: TreeFacts): string | null {
  const target = text.trim();
  if (!target || target.length > 200 || /\s/.test(target)) return null;
  const parts = path.split("/").slice(0, -1);
  for (const part of target.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  const real = parts.join("/");
  return real !== path && files.some(([name]) => name === real) ? real : null;
}

/** In a repository with many packages, the one that carries the name of the project: packages/next in vercel/next.js, packages/vue in vuejs/core. */
export function mainPackage({ owner, name }: { owner: string; name: string }, paths: string[]): string | undefined {
  const names = [name, owner].map((word) => word.toLowerCase().replace(/[-.]?js$/, ""));
  return names.map((word) => `packages/${word}/package.json`).find((path) => paths.includes(path));
}

export interface Picked {
  readme: string | null;
  manifests: string[];
  /** How many files list packages, also those that are not read. */
  manifestCount: number;
  locks: string[];
  changelog: string | null;
  workflows: string[];
  /** Settings that sometimes contain passwords by mistake. */
  settings: string[];
}

const SETTINGS = /(?:^|\/)(?:\.env(?!.*(?:example|sample|template|dist|default|test|schema))[\w.-]*|docker-compose[\w.-]*\.ya?ml|compose\.ya?ml|config\.(?:js|ts|json|py|php|ya?ml|ini)|settings\.py|application(?:-\w+)?\.(?:properties|ya?ml)|\.npmrc|\.pypirc|wp-config\.php|credentials(?:\.json)?|secrets?\.(?:json|ya?ml|py|js)|firebase[\w-]*\.(?:js|ts|json)|\.htpasswd|appsettings\.json|local\.properties|constants\.(?:js|ts|py))$/i;

export function pickFiles({ files }: TreeFacts, repo: { owner: string; name: string }): Picked {
  const own = files.filter(([path]) => !NOT_THEIRS.test(path));
  const small = (most: number) => own.filter(([, bytes]) => bytes > 0 && bytes <= most).map(([path]) => path);
  const byDepth = (paths: string[]) => [...paths].sort((a, b) => depth(a) - depth(b) || a.localeCompare(b));

  const readmes = small(1_500_000).filter(isReadme).sort((a, b) => depth(a) - depth(b) || Number(/\.(?:md|markdown|mdx)$/i.test(b)) - Number(/\.(?:md|markdown|mdx)$/i.test(a)));
  const all = byDepth(small(400_000).filter((path) => isManifest(path) && !ONLY_FOR_TESTS.test(path)));
  const main = mainPackage(repo, all);
  const rank = (path: string) => (depth(path) === 1 ? 0 : path === main ? 1 : depth(path) * 2 + Number(!path.startsWith("packages/")));
  const manifests = [...all].sort((a, b) => rank(a) - rank(b));
  const folders = new Set(manifests.slice(0, 8).map((path) => path.slice(0, path.length - fileName(path).length)));
  return {
    readme: readmes[0] ?? null,
    manifests: manifests.slice(0, 8),
    manifestCount: manifests.length,
    locks: byDepth(small(8_000_000).filter((path) => LOCK_FILES.includes(fileName(path)) && (depth(path) === 1 || folders.has(path.slice(0, path.length - fileName(path).length))))).slice(0, 3),
    changelog: byDepth(small(1_500_000).filter(isChangelog))[0] ?? null,
    workflows: small(150_000).filter((path) => /^\.github\/workflows\/[^/]+\.ya?ml$/i.test(path)).slice(0, 10),
    settings: byDepth(small(80_000).filter((path) => SETTINGS.test(path) && !ONLY_FOR_TESTS.test(path))).slice(0, 8),
  };
}
