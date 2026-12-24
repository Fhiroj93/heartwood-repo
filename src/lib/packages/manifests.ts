import type { Dependency, Registry } from "../facts";

/** Reads the files in which projects list the packages they use. Only the parts the report needs, so there is no parser for whole TOML or YAML files. */

type Found = Omit<Dependency, "file" | "locked">;
type Use = Dependency["use"];

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

function parseJson(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
}

function entries(value: unknown, registry: Registry, use: Use): Found[] {
  if (!isObject(value)) return [];
  return Object.entries(value).flatMap(([name, wanted]) => (typeof wanted === "string" ? [{ registry, name, wanted, use }] : []));
}

function packageJson(text: string): Found[] {
  const json = parseJson(text);
  if (!json) return [];
  const found = [...entries(json.dependencies, "npm", "run"), ...entries(json.optionalDependencies, "npm", "optional"), ...entries(json.devDependencies, "npm", "develop")];
  // "npm:other@1" installs another package under this name.
  return found.map((item) => {
    const alias = /^npm:((?:@[^/]+\/)?[^@]+)(?:@(.+))?$/.exec(item.wanted);
    return alias ? { ...item, name: alias[1], wanted: alias[2] ?? "*" } : item;
  });
}

/** One line such as `requests[socks]>=2.31,<3 ; python_version > "3.8"  # why` */
export function readRequirement(line: string): { name: string; wanted: string } | null {
  const text = line.replace(/(^|\s)#.*$/, "").split(";")[0].trim();
  const match = /^([A-Za-z\d][\w.-]*)\s*(?:\[[^\]]*\])?\s*(?:\(?\s*((?:[=<>!~^]=?=?|===)\s*[^)\s][^)]*)\)?)?$/.exec(text);
  return match ? { name: match[1], wanted: (match[2] ?? "").replace(/\s+/g, "") } : null;
}

const python = (line: string, use: Use): Found[] => {
  const found = readRequirement(line);
  return found ? [{ registry: "PyPI", ...found, use }] : [];
};

const requirements = (text: string, use: Use) => text.split(/\r?\n/).flatMap((line) => (/^\s*(?:-|$|#|https?:|git\+)/.test(line) ? [] : python(line, use)));

/** Splits a TOML file into its [sections]. */
function tomlSections(text: string): { name: string; body: string }[] {
  const sections: { name: string; body: string }[] = [{ name: "", body: "" }];
  for (const line of text.split(/\r?\n/)) {
    const title = /^\s*\[{1,2}\s*([^\]]+?)\s*\]{1,2}\s*(?:#.*)?$/.exec(line);
    if (title) sections.push({ name: title[1].replace(/["']/g, ""), body: "" });
    else sections[sections.length - 1].body += `${line}\n`;
  }
  return sections;
}

/** The strings in `name = ["a", "b"]`, over any number of lines. */
function tomlList(body: string, name: string): string[] {
  const start = new RegExp(`^[ \\t]*${name}[ \\t]*=[ \\t]*\\[`, "m").exec(body);
  if (!start) return [];
  let depth = 0;
  let quote = "";
  let end = start.index + start[0].length - 1;
  for (; end < body.length; end++) {
    const letter = body[end];
    if (quote) quote = letter === quote ? "" : quote;
    else if (letter === '"' || letter === "'") quote = letter;
    else if (letter === "#") while (end < body.length && body[end] !== "\n") end++;
    else if (letter === "[") depth++;
    else if (letter === "]" && --depth === 0) break;
  }
  return [...body.slice(start.index, end).replace(/^[ \t]*#.*$/gm, "").matchAll(/"([^"\n]*)"|'([^'\n]*)'/g)].map((match) => match[1] ?? match[2]);
}

/** Lines such as `name = "1.2"` or `name = { version = "1.2" }` */
function tomlTable(body: string, registry: Registry, use: Use): Found[] {
  return body.split("\n").flatMap((line) => {
    const match = /^\s*["']?([\w.@/-]+)["']?\s*=\s*(?:["']([^"']+)["']|\{.*?\bversion\s*=\s*["']([^"']+)["'].*\}|(\{))/.exec(line);
    if (!match || match[1] === "python") return [];
    return [{ registry, name: match[1], wanted: match[2] ?? match[3] ?? "", use }];
  });
}

function pyproject(text: string): Found[] {
  return tomlSections(text).flatMap(({ name, body }) => {
    if (name === "project") return tomlList(body, "dependencies").flatMap((line) => python(line, "run"));
    if (name === "project.optional-dependencies") return [...body.matchAll(/^[ \t]*["']?([\w.-]+)["']?[ \t]*=[ \t]*\[/gm)].flatMap(([, group]) => tomlList(body, group).flatMap((line) => python(line, "optional")));
    if (name === "dependency-groups") return [...body.matchAll(/^[ \t]*["']?([\w.-]+)["']?[ \t]*=[ \t]*\[/gm)].flatMap(([, group]) => tomlList(body, group).flatMap((line) => python(line, "develop")));
    if (name === "tool.poetry.dependencies") return tomlTable(body, "PyPI", "run");
    if (/^tool\.poetry\.(?:dev-dependencies|group\..+\.dependencies)$/.test(name)) return tomlTable(body, "PyPI", "develop");
    return [];
  });
}

function pipfile(text: string): Found[] {
  return tomlSections(text).flatMap(({ name, body }) => (name === "packages" ? tomlTable(body, "PyPI", "run") : name === "dev-packages" ? tomlTable(body, "PyPI", "develop") : []));
}

function cargo(text: string): Found[] {
  return tomlSections(text).flatMap(({ name, body }) => {
    const table = /^(?:target\..+\.|workspace\.)?(dependencies|dev-dependencies|build-dependencies)$/.exec(name);
    return table ? tomlTable(body, "crates.io", table[1] === "dependencies" ? "run" : "develop") : [];
  });
}

function goMod(text: string): Found[] {
  return [...text.matchAll(/^[ \t]*(?:require[ \t]+)?([\w-]+(?:\.[\w-]+)+\/\S+)[ \t]+(v[\d.][^\s/]*)(.*)$/gm)]
    .filter(([line, , , rest]) => !rest.includes("// indirect") && !line.includes("=>"))
    .map(([, name, wanted]) => ({ registry: "Go" as const, name, wanted, use: "run" as const }));
}

function gemfile(text: string): Found[] {
  return [...text.matchAll(/^[ \t]*gem[ \t]+["']([\w.-]+)["'](?:\s*,\s*["']([^"']+)["'])?/gm)].map(([, name, wanted]) => ({ registry: "RubyGems" as const, name, wanted: wanted ?? "", use: "run" as const }));
}

function pom(text: string): Found[] {
  const named = new Map([...text.matchAll(/<([\w.-]+)>\s*([\w.-]+)\s*<\/\1>/g)].map(([, name, value]) => [name, value]));
  return [...text.replace(/<dependencyManagement>[\s\S]*?<\/dependencyManagement>/g, "").matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)].flatMap(([, body]) => {
    const read = (tag: string) => new RegExp(`<${tag}>\\s*([^<]+?)\\s*</${tag}>`).exec(body)?.[1] ?? "";
    const wanted = read("version").replace(/^\$\{(.+)\}$/, (_, name: string) => named.get(name) ?? "");
    const [group, artifact] = [read("groupId"), read("artifactId")];
    return group && artifact ? [{ registry: "Maven" as const, name: `${group}:${artifact}`, wanted, use: read("scope") === "test" ? ("develop" as const) : ("run" as const) }] : [];
  });
}

function composer(text: string): Found[] {
  const json = parseJson(text);
  if (!json) return [];
  return [...entries(json.require, "Packagist", "run"), ...entries(json["require-dev"], "Packagist", "develop")].filter(({ name }) => name.includes("/"));
}

const READERS: [RegExp, (text: string, path: string) => Found[]][] = [
  [/(?:^|\/)package\.json$/, packageJson],
  [/(?:^|\/)pyproject\.toml$/, pyproject],
  [/(?:^|\/)(?:requirements[\w.-]*|requirements\/[\w.-]+)\.(?:txt|in)$/i, (text, path) => requirements(text, /dev|test|doc|lint|typing|build|ci/i.test(path) ? "develop" : "run")],
  [/(?:^|\/)Pipfile$/, pipfile],
  [/(?:^|\/)Cargo\.toml$/, cargo],
  [/(?:^|\/)go\.mod$/, goMod],
  [/(?:^|\/)composer\.json$/, composer],
  [/(?:^|\/)Gemfile$/, gemfile],
  [/(?:^|\/)pom\.xml$/, pom],
];

export const isManifest = (path: string) => READERS.some(([pattern]) => pattern.test(path));

/** All packages that a file asks for, without repeats. */
export function readManifest(path: string, text: string): Dependency[] {
  const reader = READERS.find(([pattern]) => pattern.test(path));
  if (!reader) return [];
  const found = new Map<string, Dependency>();
  for (const item of reader[1](text, path)) {
    if (item.name.length > 214 || found.has(item.name)) continue;
    found.set(item.name, { ...item, wanted: item.wanted.slice(0, 120), file: path, locked: null });
  }
  return [...found.values()];
}

/* ------------------------------------------------------------- Lock files */

export const LOCK_FILES = ["package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "uv.lock", "poetry.lock", "Pipfile.lock"];
/** Other ecosystems. We only want to know that they are there. */
export const OTHER_LOCK_FILES = ["bun.lockb", "Cargo.lock", "go.sum", "composer.lock", "Gemfile.lock", "pdm.lock", "deno.lock"];

const clean = (version: string) => version.replace(/\(.*$/, "").replace(/_.*$/, "");
/** PyPI treats Flask_SQLAlchemy and flask-sqlalchemy as the same name. */
export const sameName = (name: string) => name.toLowerCase().replace(/[-_.]+/g, "-");

/** Lock files can have many thousand lines, so each reader goes through the text once. */
function pnpmVersions(text: string): Map<string, string> {
  const chosen = new Map<string, string>();
  const listed = new Map<string, string>();
  let name = "";
  for (const line of text.split("\n")) {
    const title = /^[ \t]+(\S+):[ \t\r]*$/.exec(line);
    if (title) {
      name = title[1].replace(/^'|'$/g, "");
      // Older files only have a list such as "/qs@6.5.2:" or "/qs/6.5.2:".
      const old = /^\/((?:@[^/]+\/)?[^/@]+)[@/](\d[^(]*)/.exec(name);
      if (old && !listed.has(old[1])) listed.set(old[1], old[2]);
      continue;
    }
    const version = /^[ \t]+version:[ \t]*'?(\d[^\s']*)/.exec(line);
    // The first block that names the package is the one of the project itself.
    if (version && name && !chosen.has(name)) chosen.set(name, clean(version[1]));
  }
  return new Map([...listed, ...chosen]);
}

/** Gives the version for "name@range". */
function yarnVersions(text: string): Map<string, string> {
  const found = new Map<string, string>();
  let keys: string[] = [];
  for (const line of text.split("\n")) {
    if (/^[^\s#].*:\s*$/.test(line)) keys = line.replace(/"/g, "").replace(/:\s*$/, "").split(/,\s*/).map((key) => key.replace("@npm:", "@"));
    const version = /^[ \t]+version:?[ \t]+"?([^"\s]+)/.exec(line);
    if (version) for (const key of keys) found.set(key, version[1]);
  }
  return found;
}

/** Finds the exact versions of the given packages in a lock file. */
export function readLock(path: string, text: string, wanted: { name: string; wanted: string }[]): Map<string, string> {
  const found = new Map<string, string>();
  const file = path.split("/").pop() ?? "";
  if (file === "package-lock.json" || file === "npm-shrinkwrap.json") {
    const json = parseJson(text);
    const [packages, old] = [json?.packages, json?.dependencies];
    for (const { name } of wanted) {
      const item = isObject(packages) ? packages[`node_modules/${name}`] : isObject(old) ? old[name] : null;
      if (isObject(item) && typeof item.version === "string") found.set(name, item.version);
    }
  } else if (file === "pnpm-lock.yaml" || file === "yarn.lock" || file === "bun.lock") {
    const versions =
      file === "pnpm-lock.yaml" ? pnpmVersions(text) : file === "yarn.lock" ? yarnVersions(text) : new Map([...text.matchAll(/^[ \t]+"([^"]+)":[ \t]*\["@?[^"@]+@(\d[^"]*)"/gm)].map(([, name, version]) => [name, version]));
    for (const { name, wanted: range } of wanted) {
      const version = versions.get(file === "yarn.lock" ? `${name}@${range}` : name);
      if (version) found.set(name, version);
    }
  } else if (file === "Pipfile.lock") {
    const json = parseJson(text);
    for (const { name } of wanted) for (const group of [json?.default, json?.develop]) {
      const item = isObject(group) ? (group[sameName(name)] ?? group[name]) : null;
      if (isObject(item) && typeof item.version === "string" && !found.has(name)) found.set(name, item.version.replace(/^==/, ""));
    }
  } else {
    const locked = new Map([...text.matchAll(/^name\s*=\s*"([^"]+)"\s*\nversion\s*=\s*"([^"]+)"/gm)].map(([, name, version]) => [sameName(name), version]));
    for (const { name } of wanted) {
      const version = locked.get(sameName(name));
      if (version) found.set(name, version);
    }
  }
  return found;
}
