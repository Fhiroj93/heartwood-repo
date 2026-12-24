/**
 * Everything we read about a repository, already reduced to what the report needs.
 * Nothing in here is judged yet. The saved examples in public/examples are files of this shape.
 */

export interface RepoFacts {
  owner: string;
  name: string;
  description: string;
  homepage: string;
  topics: string[];
  stars: number;
  forks: number;
  openIssues: number;
  licence: string | null;
  createdAt: string;
  pushedAt: string;
  sizeKb: number;
  branch: string;
  isArchived: boolean;
  isTemplate: boolean;
  /** The repository this one was forked from. */
  forkOf: string | null;
  ownedByTeam: boolean;
  hasIssues: boolean;
}

export interface Person {
  name: string;
  isBot: boolean;
  /** Pairs of week number and commits. Only weeks with work. */
  weeks: [week: number, commits: number][];
}

export interface History {
  /**
   * all: every week since the first commit. year: GitHub only gave us the last 52 weeks.
   * recent: only the newest commits are known. none: nothing at all.
   */
  source: "all" | "year" | "recent" | "none";
  /** Start of week 0, in seconds since 1970. */
  firstWeek: number;
  weeks: [week: number, commits: number, added: number, removed: number][];
  people: Person[];
  /** GitHub does not count lines for projects with 10,000 commits or more. */
  hasLines: boolean;
}

export interface Release {
  tag: string;
  /** Year, month and day. */
  date: string;
  isPreview: boolean;
}

export interface Commit {
  id: string;
  message: string;
  at: string;
  who: string;
  isBot: boolean;
}

export interface Issue {
  isPull: boolean;
  isBot: boolean;
  /** Opened by somebody who belongs to the project. */
  byTeam: boolean;
  openedAt: string;
  closedAt: string | null;
  comments: number;
}

export interface TreeFacts {
  files: [path: string, bytes: number][];
  submodules: string[];
  /** GitHub stops at 100,000 files or 7 MB. */
  isCut: boolean;
}

export type Registry = "npm" | "PyPI" | "Go" | "crates.io" | "Packagist" | "RubyGems" | "Maven";

export interface Dependency {
  registry: Registry;
  name: string;
  /** The version or range as it is written in the file. */
  wanted: string;
  use: "run" | "develop" | "optional";
  /** The file that asks for it. */
  file: string;
  /** The exact version from a lock file, when there is one. */
  locked: string | null;
}

export interface PackageFacts {
  latest: string | null;
  licence: string | null;
  /** The message the authors left when they retired the package. */
  retired: string | null;
}

export type Severity = "critical" | "high" | "medium" | "low" | "unknown";

/** A published security problem in a package. */
export interface Advisory {
  id: string;
  registry: Registry;
  name: string;
  /** The version we asked about. */
  version: string;
  summary: string;
  severity: Severity;
  /** The first safe version after ours. */
  fixedIn: string | null;
}

export interface Published {
  registry: "npm" | "PyPI";
  name: string;
  /** What the authors tell people who install it, when they gave it up. */
  retired: string | null;
}

export interface Facts {
  takenAt: string;
  repo: RepoFacts;
  languages: Record<string, number>;
  history: History;
  tree: TreeFacts;
  /** Oldest first. */
  releases: Release[];
  /** Newest first, at most 100. */
  commits: Commit[];
  /** Newest first, at most 100, pull requests included. */
  issues: Issue[];
  /** The text of the files we opened, by path. */
  files: Record<string, string>;
  dependencies: Dependency[];
  /** By "registry:name". */
  /** The package that this repository publishes. Only set when the registry itself points back to the repository. */
  published: Published | null;
  packages: Record<string, PackageFacts>;
  advisories: Advisory[];
  /** What could not be read, in words for the visitor. */
  gaps: string[];
}
