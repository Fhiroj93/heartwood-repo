import { describe, expect, it } from "vitest";
import { readLock, readManifest } from "@/lib/packages/manifests";
import { fixFor, isAddressOf, usedVersion } from "@/lib/packages/registries";
import { allows, behind, lowest, readRange, readVersion, showVersion } from "@/lib/versions";

const isAllowed = (range: string, version: string) => {
  const [spans, target] = [readRange(range), readVersion(version)];
  return spans && target ? allows(spans, target) : null;
};
const gap = (range: string, latest: string) => {
  const [spans, target] = [readRange(range), readVersion(latest)];
  const found = spans && target && behind(spans, target);
  return found ? `${found.steps} ${found.by}` : null;
};

describe("versions", () => {
  it.each([
    ["^1.2.3", "1.9.0", true],
    ["^1.2.3", "2.0.0", false],
    ["^0.2.3", "0.3.0", false],
    ["~1.2.3", "1.2.9", true],
    ["~1.2.3", "1.3.0", false],
    ["1.x", "1.8.2", true],
    [">=3.8,<4", "3.12.1", true],
    ["~=1.4.2", "1.5.0", false],
    ["1.0.0 - 1.4.0", "1.4.0", true],
    ["^14 || ^16", "15.0.0", false],
    ["*", "99.0.0", true],
    ["git+https://example.com/a.git", "1.0.0", null],
    ["workspace:*", "1.0.0", null],
  ])("%s and %s: %s", (range, version, expected) => expect(isAllowed(range, version)).toBe(expected));

  it("says how far a range is behind", () => {
    expect(gap("^4.17.1", "5.3.0")).toBe("1 major");
    expect(gap("~6.5.2", "6.17.2")).toBe("12 minor");
    expect(gap("^4.17.1", "4.21.0")).toBeNull();
    // Below 1.0 the second number is the one that breaks things.
    expect(gap("^0.7.1", "0.9.0")).toBe("2 major");
  });

  it("knows the oldest version that a range accepts", () => {
    const range = readRange(">=2.1, <4");
    expect(range && showVersion(lowest(range)!)).toBe("2.1.0");
  });
});

describe("manifests", () => {
  it("reads package.json, and survives a broken one", () => {
    const found = readManifest("package.json", '{"dependencies":{"a":"^1.0.0","b":"npm:real@2.0.0","c":5},"devDependencies":{"d":"*"}}');
    expect(found.map(({ name, wanted, use }) => `${name} ${wanted} ${use}`)).toEqual(["a ^1.0.0 run", "real 2.0.0 run", "d * develop"]);
    expect(readManifest("package.json", '{"dependencies": {')).toEqual([]);
  });

  it("reads Python files", () => {
    expect(readManifest("requirements.txt", "flask==2.0.1  # web\n-r other.txt\nrequests[socks]>=2.20 ; python_version < '4'\n\nhttps://example.com/x.whl\n").map(({ name, wanted }) => `${name} ${wanted}`)).toEqual(["flask ==2.0.1", "requests >=2.20"]);
    const project = readManifest("pyproject.toml", '[project]\nname = "x"\ndependencies = [\n  "click>=8.1", # comment\n  "jinja2",\n]\n[project.optional-dependencies]\nasync = ["asgiref>=3.2"]\n[dependency-groups]\ndev = ["pytest"]\n');
    expect(project.map(({ name, use }) => `${name} ${use}`)).toEqual(["click run", "jinja2 run", "asgiref optional", "pytest develop"]);
  });

  it("finds exact versions in lock files", () => {
    const wanted = readManifest("package.json", '{"dependencies":{"qs":"^6.0.0","@a/b":"1.x"}}');
    expect(readLock("package-lock.json", JSON.stringify({ lockfileVersion: 3, packages: { "node_modules/qs": { version: "6.5.2" }, "node_modules/@a/b": { version: "1.4.0" } } }), wanted)).toEqual(new Map([["qs", "6.5.2"], ["@a/b", "1.4.0"]]));
    expect(readLock("pnpm-lock.yaml", "importers:\n\n  .:\n    dependencies:\n      '@a/b':\n        specifier: 1.x\n        version: 1.4.0(react@19.0.0)\n      qs:\n        specifier: ^6.0.0\n        version: 6.5.2\n", wanted)).toEqual(new Map([["qs", "6.5.2"], ["@a/b", "1.4.0"]]));
    expect(readLock("yarn.lock", '"@a/b@1.x":\n  version "1.4.0"\n\nqs@^6.0.0, qs@^6.1.0:\n  version "6.5.2"\n', wanted)).toEqual(new Map([["qs", "6.5.2"], ["@a/b", "1.4.0"]]));
    expect(readLock("pnpm-lock.yaml", "packages:\n\n  /@a/b@1.4.0(react@19.0.0):\n    dev: true\n\n  /qs/6.5.2:\n    dev: false\n", wanted)).toEqual(new Map([["qs", "6.5.2"], ["@a/b", "1.4.0"]]));
    expect(readLock("yarn.lock", '__metadata:\n  version: 8\n\n"qs@npm:^6.0.0, qs@npm:~6.5.2":\n  version: 6.5.2\n', wanted)).toEqual(new Map([["qs", "6.5.2"]]));
    expect(readLock("bun.lock", '{\n  "packages": {\n    "@a/b": ["@a/b@1.4.0", "", {}, "sha512-x"],\n    "qs": ["qs@6.5.2", "", {}, "sha512-y"],\n  }\n}\n', wanted)).toEqual(new Map([["qs", "6.5.2"], ["@a/b", "1.4.0"]]));
    expect(readLock("uv.lock", '[[package]]\nname = "typing-extensions"\nversion = "4.12.0"\n', readManifest("requirements.txt", "typing_extensions"))).toEqual(new Map([["typing_extensions", "4.12.0"]]));
  });

  it("takes the oldest allowed version when there is no lock file", () => {
    const [first] = readManifest("package.json", '{"dependencies":{"a":"^1.2.3"}}');
    expect(usedVersion(first)).toBe("1.2.3");
    expect(usedVersion({ ...first, locked: "1.4.0" })).toBe("1.4.0");
  });
});

describe("fixFor", () => {
  const record = { id: "X", affected: [{ package: { name: "form-data", ecosystem: "npm" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "2.5.4" }] }, { type: "SEMVER", events: [{ introduced: "3.0.0" }, { fixed: "3.0.4" }] }] }] };
  it("finds the repaired version of the same line", () => {
    expect(fixFor(record, "form-data", "2.3.2")).toBe("2.5.4");
    expect(fixFor(record, "form-data", "3.0.1")).toBe("3.0.4");
    expect(fixFor(record, "form-data", "4.0.0")).toBeNull();
    expect(fixFor(record, "other", "2.3.2")).toBeNull();
  });
});

describe("the package of a repository", () => {
  const next = { owner: "vercel", name: "next.js" };
  it.each(["vercel/next.js", "github:vercel/next.js", "git+https://github.com/Vercel/next.js.git", "https://github.com/vercel/next.js/tree/canary/packages/next", "git@github.com:vercel/next.js.git#main"])("is recognised by %s", (address) => expect(isAddressOf(address, next)).toBe(true));
  it.each(["", "vercel/next", "https://github.com/vercel/next.js-site", "https://example.com/vercel/next.js", "gitlab:vercel/next.js"])("is not taken from somebody else: %j", (address) => expect(isAddressOf(address, next)).toBe(false));
});
