import { describe, expect, it } from "vitest";
import { linkTarget, pickFiles } from "@/lib/github/pick";
import { historyFromActivity, historyFromCommits, historyFromContributors, commitFacts, isBotName, releaseFacts, releasesFromChangelog } from "@/lib/github/reduce";
import { buildRings } from "@/lib/rings/build";
import { describeSlice, keyMoments, ringText, ringTitle } from "@/lib/rings/story";
import { ageAt, distanceAt, grow, ringAt } from "@/lib/slice/grow";
import { number } from "@/lib/words";
import { example, rawCommit, student } from "./helpers";

const WEEK = 604800;

describe("numbers in sentences", () => {
  it("are easy to read", () => expect([0, 7, 999, 1000, 12345.6, 1234567, -4321].map(number)).toEqual(["0", "7", "999", "1,000", "12,346", "1,234,567", "-4,321"]));
});

describe("what GitHub sends", () => {
  it("adds up the weeks of all people and leaves out empty ones", () => {
    const week = (index: number, c: number, a = 0, d = 0) => ({ w: 1_600_000_000 + index * WEEK, c, a, d });
    const history = historyFromContributors([
      { author: { login: "ana", type: "User" }, weeks: [week(0, 2, 10, 1), week(1, 0), week(2, 1)] },
      { author: { login: "renovate[bot]", type: "Bot" }, weeks: [week(0, 1), week(1, 0), week(2, 5)] },
    ] as never);
    expect(history.weeks).toEqual([[0, 3, 10, 1], [2, 6, 0, 0]]);
    expect(history.people.map(({ name, isBot }) => [name, isBot])).toEqual([["renovate[bot]", true], ["ana", false]]);
  });

  it("follows a README that is only a link to another file", () => {
    const tree = { files: [["README.md", 27], ["packages/next/README.md", 900], ["docs/README.md", 12]] } as never;
    expect(linkTarget("README.md", "packages/next/README.md", tree)).toBe("packages/next/README.md");
    expect(linkTarget("docs/README.md", "../README.md\n", tree)).toBe("README.md");
    expect(["# Hello", "nowhere.md", "README.md", "", "../../../etc/passwd"].map((text) => linkTarget("README.md", text, tree))).toEqual([null, null, null, null, null]);
  });

  it("reads the package that carries the name of the project first", () => {
    const paths = ["apps/docs/package.json", "apps/web/package.json", "bench/package.json", "package.json", "packages/create/package.json", "packages/next/package.json", "tests/package.json"];
    const { manifests, manifestCount } = pickFiles({ files: paths.map((path) => [path, 10]), submodules: [], isCut: false }, { owner: "vercel", name: "next.js" });
    expect(manifests).toEqual(["package.json", "packages/next/package.json", "bench/package.json", "packages/create/package.json", "apps/web/package.json"]);
    expect(manifestCount).toBe(5);
  });

  it("knows programs from people", () => {
    expect(["dependabot[bot]", "claude", "my-robot"].map((name) => isBotName(name))).toEqual([true, true, true]);
    expect(["claudette", "abbott", "robotto-fan"].map((name) => isBotName(name))).toEqual([false, false, false]);
  });

  it("reads dates from different changelogs", () => {
    const tags = (text: string) => releasesFromChangelog(text).map(({ tag, date }) => `${tag} ${date}`);
    expect(tags("4.0.0 / 2014-04-09\n====\n\n3.9.0 / 2014-03-01\n===")).toEqual(["4.0.0 2014-04-09", "3.9.0 2014-03-01"]);
    expect(tags("## [1.2.0] - 2020-01-31\n- x\n## v1.1.0 (March 3rd, 2019)")).toEqual(["1.2.0 2020-01-31", "1.1.0 2019-03-03"]);
    expect(tags("Version 0.1\n-----------\n\nReleased 2010-04-16")).toEqual(["0.1 2010-04-16"]);
    expect(tags("## Unreleased\n- 1.2.3 is mentioned here on 2020-01-01")).toEqual([]);
  });

  it("puts the registry, the changelog and GitHub together without counting twice", () => {
    const list = releaseFacts([{ tag_name: "v1.1.0", published_at: "2021-02-01T00:00:00Z", created_at: "", prerelease: false }] as never, "1.0.0 / 2020-01-01", { versions: [{ versionKey: { version: "1.0.0" }, publishedAt: "2020-01-02T00:00:00Z" }, { versionKey: { version: "1.1.0" }, publishedAt: "2021-02-01T00:00:00Z" }] });
    expect(list.map(({ tag, date }) => `${tag} ${date}`)).toEqual(["1.0.0 2020-01-02", "v1.1.0 2021-02-01"]);
  });
});

describe("rings", () => {
  it("chooses rings that fit the age", () => {
    const unit = (first: string) => {
      const commits = commitFacts([rawCommit("Second", "2026-12-20T10:00:00Z"), rawCommit("First", first)]);
      return buildRings(student({ commits, history: historyFromCommits(commits, true) })).unit;
    };
    expect(["2026-12-01T10:00:00Z", "2026-08-01T10:00:00Z", "2024-01-01T10:00:00Z", "2015-01-01T10:00:00Z", "1995-01-01T10:00:00Z"].map(unit)).toEqual(["day", "week", "month", "quarter", "year"]);
  });

  it("keeps every commit exactly once", () => {
    for (const name of ["express", "flask", "request"] as const) {
      const facts = example(name);
      const rings = buildRings(facts);
      const total = facts.history.weeks.reduce((sum, [, commits]) => sum + commits, 0);
      expect(rings.list.reduce((sum, { commits }) => sum + commits, 0)).toBe(total);
      expect(rings.commits).toBe(total);
      expect(rings.list.flatMap(({ releases }) => releases)).toHaveLength(facts.releases.length);
    }
  });

  it("handles one commit, no commit, and only the last year", () => {
    const commits = commitFacts([rawCommit("Start", "2026-12-20T10:00:00Z")]);
    const one = buildRings(student({ commits, history: historyFromCommits(commits, true) }));
    expect(one.list.length).toBeGreaterThan(0);
    expect(describeSlice("x", one)).toContain("1 commit");
    const none = buildRings(student({ commits: [], history: historyFromCommits([], true) }));
    expect(none.list).toEqual([]);
    expect(keyMoments(none)).toEqual([]);
    expect(describeSlice("x", none)).toContain("no history");
    const year = historyFromActivity(Array.from({ length: 52 }, (_, index) => ({ week: 1_766_000_000 + index * WEEK, total: index % 5 })));
    expect(year.source).toBe("year");
    expect(buildRings(student({ commits: [], history: year })).list.length).toBeGreaterThan(5);
  });

  it("tells the story of a real project", () => {
    const rings = buildRings(example("express"));
    expect(rings.unit).toBe("quarter");
    expect(ringTitle(rings.list[0], rings.unit)).toBe("April to June 2009");
    const moments = keyMoments(rings);
    expect(moments[0]).toEqual({ ring: 0, why: "Here it began" });
    expect(moments.at(-1)?.why).toBe("Growing right now");
    const busiest = moments.find(({ why }) => why.startsWith("The busiest"));
    expect(busiest && ringText(rings.list[busiest.ring])).toMatch(/^\d[\d,]* commits by \d+ people\./);
  });
});

describe("the grown slice", () => {
  const rings = buildRings(example("flask"));
  const wood = grow("pallets/flask", rings);
  it("is the same every time, and ages rise from the pith to the bark", () => {
    expect(grow("pallets/flask", rings).table).toEqual(wood.table);
    for (const angle of [0, 1.3, 3.1, 5.9]) {
      let before = -1;
      for (let step = 0; step <= 40; step++) {
        const age = ageAt(wood, angle, (distanceAt(wood, angle, 1) * step) / 40);
        expect(age).toBeGreaterThanOrEqual(before - 1e-3);
        before = age;
      }
    }
  });
  it("finds the ring under the pointer", () => {
    expect(ringAt(wood, 0)).toBe(0);
    expect(ringAt(wood, 0.9999)).toBe(rings.list.length - 1);
  });
});
