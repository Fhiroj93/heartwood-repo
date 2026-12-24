import { NOT_THEIRS } from "../github/pick";
import type { Report } from "../report";

/** What the model gets to read. The page shows this list before anything is sent. */
export interface GuideFiles {
  readme: string | null;
  files: string[];
  /** Names of files, so that the model knows what exists. */
  names: string[];
}

const MOST_NAMES = 300;
const MOST_FILES = 6;
const LARGEST = 300 * 1024;
const MANIFEST = /^(?:package\.json|pyproject\.toml|setup\.py|Cargo\.toml|go\.mod|composer\.json|Gemfile|pom\.xml|build\.gradle(?:\.kts)?)$/;

/** The files a newcomer would open first. A file that may hold a private key is never sent. */
export function guideFiles({ facts, readme, structure, risks }: Report): GuideFiles {
  const risky = new Set(risks.filter(({ kind }) => kind === "secret").map(({ where }) => where.split(", line")[0]));
  const sizes = new Map(facts.tree.files);
  const wanted = [...facts.tree.files.map(([path]) => path).filter((path) => MANIFEST.test(path)), ...structure.start.map(({ path }) => path), ...structure.largest.map(([path]) => path)];
  const files = [...new Set(wanted)].filter((path) => path !== readme.path && !risky.has(path) && (sizes.get(path) ?? LARGEST) < LARGEST).slice(0, MOST_FILES);
  const names = facts.tree.files
    .map(([path]) => path)
    .filter((path) => !NOT_THEIRS.test(path))
    .sort((a, b) => a.split("/").length - b.split("/").length)
    .slice(0, MOST_NAMES);
  return { readme: readme.path, files, names };
}
