import type { Commit, Dependency, Facts, History, Published, Release, TreeFacts } from "../facts";
import { readLock, readManifest } from "../packages/manifests";
import { lookUpAdvisories, lookUpOwnPackage, lookUpPackages, MOST_PACKAGES } from "../packages/registries";
import type { Address } from "./address";
import { ask, GitHubError, openFile, pause } from "./client";
import { linkTarget, pickFiles } from "./pick";
import type { StepId, StepReport } from "./steps";
import { commitFacts, historyFromActivity, historyFromCommits, historyFromContributors, issueFacts, noHistory, releaseFacts, repoFacts, treeFacts, type RawCommit, type RawContributor, type RawIssue, type RawPublished, type RawRelease, type RawRepo, type RawTree } from "./reduce";

/** What is needed to draw the slice. It is ready before the rest of the report. */
export type Growth = Pick<Facts, "repo" | "history" | "commits" | "releases" | "takenAt">;

interface Options {
  signal?: AbortSignal;
  onStep?: (report: StepReport) => void;
  onGrowth?: (growth: Growth) => void;
}

/** GitHub counts commits in the background and says "not yet" until it is done. */
const WAITS = [1200, 2200, 3600, 5000];

async function whenReady<T>(path: string, waits: number[], signal: AbortSignal | undefined, onWait: () => void): Promise<T | null> {
  for (let i = 0; ; i++) {
    const answer = await ask<T>(path, signal);
    if (answer !== null || i >= waits.length) return answer;
    onWait();
    await pause(waits[i], signal);
  }
}

/** Reads a repository with about seven questions to the GitHub API. Everything else comes from places that do not count. */
export async function collect({ owner, name }: Address, { signal, onStep, onGrowth }: Options = {}): Promise<Facts> {
  const gaps: string[] = [];
  const step = (id: StepId, state: StepReport["state"], note?: string) => onStep?.({ step: id, state, note });
  /** A missing part must not cost the visitor the whole report. */
  const orElse = async <T>(job: Promise<T>, fallback: T, gap: string): Promise<T> => {
    try {
      return await job;
    } catch (error) {
      if (error instanceof GitHubError && error.kind === "cancelled") throw error;
      if (error instanceof GitHubError && error.kind === "empty") return fallback;
      const why = error instanceof GitHubError && error.kind === "limit" ? " because your requests to GitHub were used up" : "";
      gaps.push(`${gap}${why}.`);
      return fallback;
    }
  };

  step("repo", "working");
  const raw = await ask<RawRepo>(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`, signal);
  if (!raw) throw new GitHubError("unknown", "GitHub sent an empty answer. Try again in a minute.");
  const repo = repoFacts(raw);
  const base = `/repos/${repo.owner}/${repo.name}`;
  step("repo", "done");

  const takenAt = new Date().toISOString();
  const readHistory = async (): Promise<{ commits: Commit[]; history: History }> => {
    step("history", "working");
    const list = await orElse(ask<RawCommit[]>(`${base}/commits?per_page=100`, signal), [], "I could not read the newest commits");
    const commits = commitFacts(list ?? []);
    let history = historyFromCommits(commits, true);
    if ((list?.length ?? 0) >= 100) {
      const slow = () => step("history", "working", "GitHub is still counting. This can take a few seconds.");
      const people = await orElse(whenReady<RawContributor[]>(`${base}/stats/contributors`, WAITS, signal, slow), null, "GitHub did not send the full history");
      history = people?.length ? historyFromContributors(people) : noHistory;
      if (history.source === "none") {
        const year = await orElse(whenReady<{ week: number; total: number }[]>(`${base}/stats/commit_activity`, [1500], signal, slow), null, "GitHub did not send the last year either");
        history = year?.length ? historyFromActivity(year) : noHistory;
        if (history.source === "none") history = historyFromCommits(commits, false);
        gaps.push(history.source === "year" ? "GitHub is still counting the older commits, so the rings only show the last year. Try again in a few minutes." : "GitHub is still counting, so the rings only show the newest 100 commits. Try again in a few minutes.");
      }
    }
    step("history", history.source === "all" ? "done" : "partly");
    return { commits, history };
  };

  const readTree = async (): Promise<TreeFacts> => {
    step("tree", "working");
    const tree = await orElse(ask<RawTree>(`${base}/git/trees/${encodeURIComponent(repo.branch)}?recursive=1`, signal), null, "I could not read the list of files");
    const facts = tree ? treeFacts(tree) : { files: [], submodules: [], isCut: false };
    if (facts.isCut) gaps.push("This repository is so large that GitHub only sent a part of the file list.");
    step("tree", tree && !facts.isCut ? "done" : "partly");
    return facts;
  };

  const readActivity = async () => {
    step("activity", "working");
    const [releases, issues, languages] = await Promise.all([
      orElse(ask<RawRelease[]>(`${base}/releases?per_page=100`, signal), [], "I could not read the releases"),
      orElse(ask<RawIssue[]>(`${base}/issues?state=all&per_page=100&sort=created&direction=desc`, signal), [], "I could not read the issues"),
      orElse(ask<Record<string, number>>(`${base}/languages`, signal), {}, "I could not read the languages"),
    ]);
    step("activity", "done");
    return { releases: releases ?? [], issues: issueFacts(issues ?? []), languages: languages ?? {} };
  };

  const readFiles = async (tree: Promise<TreeFacts>) => {
    const paths = await tree;
    const picked = pickFiles(paths, repo);
    if (picked.manifestCount > picked.manifests.length) gaps.push(`${picked.manifestCount} files list packages here. I read the ${picked.manifests.length} most important ones.`);
    step("files", "working");
    const open = async (path: string) => {
      const text = await openFile(repo, path, signal);
      const target = text && linkTarget(path, text, paths);
      return [path, target ? await openFile(repo, target, signal) : text] as const;
    };
    const [kept, locks, changelog] = await Promise.all([
      Promise.all([...(picked.readme ? [picked.readme] : []), ...picked.manifests, ...picked.workflows, ...picked.settings].map(open)),
      Promise.all(picked.locks.map(open)),
      picked.changelog ? openFile(repo, picked.changelog, signal) : null,
    ]);
    const files: Record<string, string> = Object.fromEntries(kept.flatMap(([path, text]) => (text === null ? [] : [[path, text.slice(0, 300_000)]])));
    if (repo.ownedByTeam) for (const path of await findShared(repo.owner, paths, signal)) files[`org:${path}`] = "yes";
    const dependencies = readDependencies(files, picked.manifests, Object.fromEntries(locks.flatMap(([path, text]) => (text ? [[path, text]] : []))));
    const published = repo.forkOf ? null : await lookUpOwnPackage(repo, files, signal);
    const versions = published ? await readVersions(published, signal) : {};
    step("files", "done");
    return { files, dependencies, changelog: changelog ?? "", published, versions };
  };

  const treeJob = readTree();
  const [{ commits, history }, tree, activity, opened] = await Promise.all([readHistory(), treeJob, readActivity(), readFiles(treeJob)]);
  const releases: Release[] = releaseFacts(activity.releases, opened.changelog, opened.versions);
  onGrowth?.({ repo, history, commits, releases, takenAt });

  const { dependencies } = opened;
  step("packages", "working");
  step("safety", "working");
  const [packages, advisories] = await Promise.all([
    lookUpPackages(dependencies, signal).then((found) => (step("packages", "done"), found)),
    lookUpAdvisories(dependencies, signal).then(
      (found) => (step("safety", "done"), found),
      () => {
        gaps.push("The OSV database did not answer, so known security problems are not checked.");
        step("safety", "partly");
        return [];
      },
    ),
  ]);
  if (signal?.aborted) throw new GitHubError("cancelled", "Stopped.");
  const known = new Set(dependencies.filter(({ registry }) => registry === "npm" || registry === "PyPI").map(({ registry, name: item }) => `${registry}:${item}`));
  if (known.size > MOST_PACKAGES) gaps.push(`The package files name ${known.size} packages. I compared the first ${MOST_PACKAGES} with their newest versions.`);
  else if (known.size > Object.keys(packages).length) gaps.push(`${known.size - Object.keys(packages).length} of ${known.size} packages were not found in the public registry.`);

  return { takenAt, repo, languages: activity.languages, history, tree, releases, commits, issues: activity.issues, files: opened.files, dependencies, published: opened.published, packages, advisories, gaps };
}

/** Every package that the project asks for, with the exact version when a lock file knows it. */
export function readDependencies(files: Record<string, string>, manifests: string[], locks: Record<string, string>): Dependency[] {
  const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);
  return manifests.flatMap((path) => {
    const found = readManifest(path, files[path] ?? "");
    for (const [lock, text] of Object.entries(locks)) {
      // In a workspace one lock file at the top covers all folders.
      if (folderOf(lock) !== folderOf(path) && folderOf(lock) !== "") continue;
      const versions = readLock(lock, text, found.filter(({ locked }) => !locked));
      for (const item of found) item.locked ??= versions.get(item.name) ?? null;
    }
    return found;
  });
}

/** An organisation can keep these files once, for all its repositories, in a repository called .github. */
async function findShared(owner: string, tree: TreeFacts, signal?: AbortSignal): Promise<string[]> {
  const missing = ["SECURITY.md", "CONTRIBUTING.md", "CODE_OF_CONDUCT.md"].filter((name) => {
    const word = name.slice(0, -3).toLowerCase();
    return !tree.files.some(([path]) => new RegExp(`^(?:\\.github/|docs/)?${word}(?:\\.\\w+)?$`, "i").test(path));
  });
  const texts = await Promise.all(missing.map((name) => openFile({ owner, name: ".github", branch: "HEAD" }, name, signal)));
  return missing.filter((_, index) => texts[index]);
}

/** The registry knows the date of every version, also of those that GitHub has no release for. */
async function readVersions({ registry, name }: Published, signal?: AbortSignal): Promise<RawPublished> {
  try {
    const response = await fetch(`https://api.deps.dev/v3/systems/${registry.toLowerCase()}/packages/${encodeURIComponent(name)}`, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
    return response.ok ? ((await response.json()) as RawPublished) : {};
  } catch {
    return {};
  }
}
