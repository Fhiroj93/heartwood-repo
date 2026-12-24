import type { Advisory, Dependency, PackageFacts, Published, Registry, Severity } from "../facts";
import { mainPackage } from "../github/pick";
import { compare, lowest, readRange, readVersion, showVersion } from "../versions";

/** Asks the public package registries and the OSV database of known security problems. None of them needs a key. */

const AT_ONCE = 8;
/** Enough for nearly every project. More would keep people waiting. */
export const MOST_PACKAGES = 70;
const MOST_ADVISORIES = 40;

export const packageKey = ({ registry, name }: { registry: Registry; name: string }) => `${registry}:${name}`;

/** Runs a job for every item, a few at a time. A job that fails gives null, so one missing package never stops the report. */
export async function each<T, R>(items: T[], job: (item: T) => Promise<R>, signal?: AbortSignal): Promise<(R | null)[]> {
  const results: (R | null)[] = new Array(items.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < items.length && !signal?.aborted) {
      const index = next++;
      results[index] = await job(items[index]).catch(() => null);
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, items.length) }, worker));
  return results;
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  // These services are free and sometimes stumble for a moment, so a server error gets two more tries.
  for (let turn = 0; ; turn++) {
    const response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", ...init });
    if (response.ok) return (await response.json()) as T;
    if ((response.status < 500 && response.status !== 429) || turn === 2) throw new Error(`${response.status} from ${new URL(url).host}`);
    await new Promise((resolve) => setTimeout(resolve, 500 * (turn + 1)));
  }
}

interface NpmLatest {
  repository?: string | { url?: string };
  version?: string;
  license?: string | { type?: string };
  deprecated?: string | boolean;
}

const askNpm = (name: string, signal?: AbortSignal) => getJson<NpmLatest>(`https://registry.npmjs.org/${name.replace("/", "%2F")}/latest`, { signal });
const askPyPi = (name: string, signal?: AbortSignal) => getJson<PyPiAnswer>(`https://pypi.org/pypi/${encodeURIComponent(name)}/json`, { signal });

async function fromNpm(name: string, signal?: AbortSignal): Promise<PackageFacts> {
  const { version, license, deprecated } = await askNpm(name, signal);
  return {
    latest: version ?? null,
    licence: (typeof license === "object" ? license?.type : license) ?? null,
    retired: deprecated ? String(deprecated === true ? "The authors marked it as deprecated." : deprecated).slice(0, 240) : null,
  };
}

interface PyPiAnswer {
  info: { version: string; license_expression?: string | null; license?: string | null; classifiers?: string[]; home_page?: string | null; project_urls?: Record<string, string> | null };
}

async function fromPyPi(name: string, signal?: AbortSignal): Promise<PackageFacts> {
  const { info } = await askPyPi(name, signal);
  const classifier = info.classifiers?.find((item) => item.startsWith("License :: OSI Approved :: "))?.split(" :: ").pop();
  const short = info.license && info.license.length < 40 ? info.license : null;
  return {
    latest: info.version,
    licence: info.license_expression || short || classifier || null,
    retired: info.classifiers?.includes("Development Status :: 7 - Inactive") ? "The authors say that it is inactive." : null,
  };
}

/** The newest version, the licence and a possible "do not use this any more" for npm and PyPI packages. */
export async function lookUpPackages(dependencies: Dependency[], signal?: AbortSignal): Promise<Record<string, PackageFacts>> {
  const wanted = new Map(dependencies.filter(({ registry }) => registry === "npm" || registry === "PyPI").map((item) => [packageKey(item), item]));
  const list = [...wanted.values()].sort((a, b) => Number(a.use === "develop") - Number(b.use === "develop")).slice(0, MOST_PACKAGES);
  const answers = await each(list, ({ registry, name }) => (registry === "npm" ? fromNpm(name, signal) : fromPyPi(name, signal)), signal);
  return Object.fromEntries(list.flatMap((item, index) => (answers[index] ? [[packageKey(item), answers[index]]] : [])));
}

/** Whether an address in a registry means this repository. npm also takes short forms, such as "vercel/next.js" and "github:vercel/next.js". */
export function isAddressOf(address: string, { owner, name }: { owner: string; name: string }): boolean {
  const plain = address.toLowerCase().split(/[#?]/)[0].replace(/\/$/, "").replace(/\.git$/, "").replace("github.com:", "github.com/").replace(/^(?:github:)?(?=[\w.-]+\/[\w.-]+$)/, "github.com/");
  return `${plain}/`.includes(`github.com/${owner}/${name}/`.toLowerCase());
}

/**
 * The package that a repository publishes. Many first projects have a name in package.json that belongs to somebody else's
 * package, so the registry has to point back to this repository.
 */
export async function lookUpOwnPackage({ owner, name }: { owner: string; name: string }, files: Record<string, string>, signal?: AbortSignal): Promise<Published | null> {
  const pointsHere = (address: string) => isAddressOf(address, { owner, name });
  const npm = ["package.json", mainPackage({ owner, name }, Object.keys(files)) ?? ""].map((path) => files[path] ?? "").find((text) => text && !/"private"\s*:\s*true/.test(text)) ?? "";
  const npmName = /"name"\s*:\s*"([^"]+)"/.exec(npm)?.[1];
  const pypiName = /^\s*name\s*=\s*["']([^"']+)["']/m.exec(files["pyproject.toml"] ?? "")?.[1];
  try {
    if (npmName) {
      const { repository, deprecated } = await askNpm(npmName, signal);
      if (pointsHere((typeof repository === "object" ? repository.url : repository) ?? "")) return { registry: "npm", name: npmName, retired: deprecated ? String(deprecated).slice(0, 240) : null };
    } else if (pypiName) {
      const { info } = await askPyPi(pypiName, signal);
      if ([info.home_page ?? "", ...Object.values(info.project_urls ?? {})].some(pointsHere)) return { registry: "PyPI", name: pypiName, retired: null };
    }
  } catch {
    // Not in the registry, which is normal for most repositories.
  }
  return null;
}

/** The version that a project really uses, or the oldest one it accepts when there is no lock file. */
export function usedVersion({ locked, wanted, registry }: Dependency): string | null {
  if (locked) return locked;
  const range = readRange(wanted, registry === "crates.io");
  const version = range && lowest(range);
  return version && showVersion(version);
}

interface OsvEvent {
  introduced?: string;
  fixed?: string;
  last_affected?: string;
}

export interface OsvRecord {
  id: string;
  summary?: string;
  details?: string;
  aliases?: string[];
  withdrawn?: string;
  database_specific?: { severity?: string };
  affected?: { package?: { name: string; ecosystem: string }; ranges?: { type: string; events: OsvEvent[] }[] }[];
}

/** The first safe version on the line that `version` is on. */
export function fixFor(record: OsvRecord, name: string, version: string): string | null {
  const ours = readVersion(version);
  if (!ours) return null;
  let best: string | null = null;
  for (const { package: about, ranges } of record.affected ?? []) {
    if (about?.name.toLowerCase() !== name.toLowerCase()) continue;
    for (const { type, events } of ranges ?? []) {
      if (type === "GIT") continue;
      let isAffected = false;
      for (const { introduced, fixed } of events) {
        if (introduced !== undefined) {
          const start = readVersion(introduced);
          isAffected = introduced === "0" || (start !== null && compare(start, ours) <= 0);
        }
        const end = fixed === undefined ? null : readVersion(fixed);
        if (isAffected && end && compare(end, ours) > 0) {
          const other = best && readVersion(best);
          if (!other || compare(end, other) < 0) best = fixed ?? null;
          isAffected = false;
        }
      }
    }
  }
  return best;
}

const SEVERITIES: Record<string, Severity> = { CRITICAL: "critical", HIGH: "high", MODERATE: "medium", MEDIUM: "medium", LOW: "low" };

/** Looks for published security problems in the exact versions that the project uses. */
export async function lookUpAdvisories(dependencies: Dependency[], signal?: AbortSignal): Promise<Advisory[]> {
  const asked = new Map<string, { registry: Registry; name: string; version: string }>();
  for (const item of dependencies) {
    const version = usedVersion(item);
    if (version) asked.set(`${packageKey(item)}@${version}`, { registry: item.registry, name: item.name, version });
  }
  const list = [...asked.values()].slice(0, 400);
  if (!list.length) return [];
  const { results } = await getJson<{ results: { vulns?: { id: string }[] }[] }>("https://api.osv.dev/v1/querybatch", {
    method: "POST",
    signal,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ queries: list.map(({ registry, name, version }) => ({ package: { name, ecosystem: registry }, version })) }),
  });

  const pairs = results.flatMap(({ vulns }, index) => (vulns ?? []).map(({ id }) => ({ id, ...list[index] })));
  const ids = [...new Set(pairs.map(({ id }) => id))].sort((a, b) => Number(b.startsWith("GHSA")) - Number(a.startsWith("GHSA"))).slice(0, MOST_ADVISORIES);
  const records = new Map((await each(ids, (id) => getJson<OsvRecord>(`https://api.osv.dev/v1/vulns/${id}`, { signal }), signal)).flatMap((record) => (record ? [[record.id, record]] : [])));

  return pairs.flatMap(({ id, registry, name, version }): Advisory[] => {
    const record = records.get(id);
    if (!record || record.withdrawn) return [];
    // The same problem is often listed twice, once by GitHub and once by the Python project.
    const isTwin = !id.startsWith("GHSA") && record.aliases?.some((alias) => alias.startsWith("GHSA") && pairs.some((other) => other.id === alias && other.name === name));
    if (isTwin) return [];
    const summary = (record.summary ?? record.details ?? "").split("\n")[0].slice(0, 200);
    return [{ id, registry, name, version, summary, severity: SEVERITIES[record.database_specific?.severity?.toUpperCase() ?? ""] ?? "unknown", fixedIn: fixFor(record, name, version) }];
  });
}
