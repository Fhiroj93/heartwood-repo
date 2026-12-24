import { describe, expect, it } from "vitest";
import { analyse, totalScore } from "@/lib/report";
import { badgeLine, toMarkdown } from "@/lib/report/markdown";
import { isClearMessage } from "@/lib/report/pulse";
import { localPath, outline, readReadme } from "@/lib/report/readme";
import { readWorkflows } from "@/lib/report/security";
import { editLink } from "@/lib/report/steps";
import { example, student } from "./helpers";

const context = { owner: "o", name: "n", branch: "main", files: [["docs/a.md", 1], ["README.md", 1]] as [string, number][], isCut: false, kind: "library" as const, size: "personal" as const };

describe("README", () => {
  it("rewards a README that helps a newcomer", () => {
    const good = "# Kettle\n\nKettle warms up your test database before every run.\n\n![Terminal](docs/a.md)\n\n## Install\n\n```sh\nnpm install kettle\n```\n\n## Use\n\n```js\nimport { warm } from \"kettle\";\nawait warm(db);\n```\n\n[Guide](docs/a.md)\n\n## Licence\n\nMIT\n\n" + "It works with every database that speaks SQL. ".repeat(12);
    const report = readReadme("README.md", good, context);
    expect(report.score).toBeGreaterThanOrEqual(95);
    expect(report.parts.find(({ id }) => id === "what")?.found).toContain("Kettle warms up");
    expect(readReadme("README.md", "# x", context).score).toBeLessThan(25);
    expect(readReadme(null, "", context).score).toBe(0);
  });

  it("reports only links that are really broken", () => {
    expect(readReadme("README.md", "Read [this](docs/a.md), [that](gone.md#top), [this branch](https://github.com/o/n/blob/main/docs/a.md), [another branch](https://raw.githubusercontent.com/o/n/refs/heads/stable/x.svg) and [the web](https://example.com).", context).broken).toEqual(["gone.md"]);
    expect(localPath("../../issues", "README.md", context)).toBeNull();
    expect(localPath("https://raw.githubusercontent.com/o/n/refs/heads/main/docs/a.md", "README.md", context)).toBe("docs/a.md");
  });

  it("understands reStructuredText", () => {
    const { headings, code } = outline("README.rst", "Flask\n=====\n\nA small framework for the web and for you.\n\n.. code-block:: python\n\n    import flask\n    app = flask.Flask(__name__)\n\nLinks\n-----\n");
    expect(headings.map(({ text }) => text)).toEqual(["Flask", "Links"]);
    expect(code[0]).toMatchObject({ language: "python" });
  });

  it("is not stopped by text made to trap it", () => {
    const traps = ["<h1>", "<!--", "![", "[", "[[a]", "<a ", "`", "<img src=", "| ", "* "].map((part) => part.repeat(Math.floor(60_000 / part.length)));
    const began = performance.now();
    for (const trap of traps) readReadme("README.md", trap, context);
    readWorkflows({ ".github/workflows/a.yml": `run: |\n${"      \n".repeat(8000)}` });
    expect(performance.now() - began).toBeLessThan(6000);
  });
});

describe("security", () => {
  const read = (text: string) => readWorkflows({ ".github/workflows/a.yml": text }).map(({ id }) => id.split(":")[0]);
  it("finds text from strangers in commands, and not the safe way", () => {
    expect(read("jobs:\n  a:\n    steps:\n      - run: |\n          echo ${{ github.event.issue.title }}\n")).toEqual(["inject"]);
    expect(read('jobs:\n  a:\n    steps:\n      - run: echo "$TITLE"\n        env:\n          TITLE: ${{ github.event.issue.title }}\n')).toEqual([]);
  });
  it("knows the dangerous form of pull_request_target", () => {
    const start = "on: pull_request_target\njobs:\n  a:\n    steps:\n      - uses: actions/checkout@v4\n";
    expect(read(`${start}        with:\n          ref: \${{ github.event.pull_request.head.sha }}\n`)).toEqual(["target"]);
    expect(readWorkflows({ ".github/workflows/a.yml": start })[0].isSerious).toBe(false);
    expect(read("jobs:\n  a:\n    steps:\n      - uses: someone/thing@main\n      - uses: actions/checkout@v4\n")).toEqual(["loose"]);
  });
  it("finds a real key in a settings file and ignores samples", () => {
    // Put together here, so that no scanner takes this test for a leak.
    const key = ["AKIA", "Q7DKN2LM", "4RTYWSXP"].join("");
    expect(analyse(student({}, { "config.js": `const id = "${key}";` })).risks.some(({ where }) => where === "config.js, line 1")).toBe(true);
    expect(analyse(student({}, { "config.js": 'const id = "AKIAEXAMPLEEXAMPLE12";' })).risks.some(({ where }) => where.startsWith("config.js"))).toBe(false);
  });
});

describe("the report of a first project", () => {
  const report = analyse(student());
  it("judges it as a personal project and leaves out what does not fit", () => {
    expect(report.profile).toMatchObject({ size: "personal", kind: "app", language: "JavaScript", packageName: null });
    const ids = report.layers.flatMap(({ checks }) => checks.map(({ id }) => id));
    for (const id of ["policy", "conduct", "contributing", "carriers", "types"]) expect(ids).not.toContain(id);
  });
  it("dates the first commit by its real day, not by the start of the ring", () => expect(report.overview.join(" ")).toContain("The first commit is from October 2026"));
  it("puts the public .env first, then the changes that help the most", () => {
    expect(report.steps[0].id).toBe("secrets");
    const ids = report.steps.map(({ id }) => id);
    expect(ids).toEqual(expect.arrayContaining(["holes", "readme", "licence", "clean", "tests", "ci"]));
    expect(report.steps.length).toBeLessThanOrEqual(10);
  });
  it("offers finished files that GitHub can open", () => {
    const licence = report.steps.find(({ id }) => id === "licence");
    expect(licence?.file?.content).toContain("Copyright (c) 2026 maya-example");
    expect(editLink(report.facts.repo, licence!.file!)).toMatch(/^https:\/\/github\.com\/maya-example\/todo-app\/new\/main\?filename=LICENSE&value=MIT/);
  });
  it("does not say that the project is on npm only because package.json has a name", () => expect(report.overview.join(" ")).not.toContain("published"));
  it("counts vague commit messages", () => {
    expect(["fix", "Update README.md", "final final", "wip", "updates"].map(isClearMessage)).toEqual([false, false, false, false, false]);
    expect(["Add a dark theme", "5.3.0 (#7468)", "deps: qs@^6.14.0", "fix(router): keep the slash"].map(isClearMessage)).toEqual([true, true, true, true]);
  });
});

describe("scores", () => {
  it("are the weighted average of the layers that could be judged", () => {
    const layer = (weight: number, score: number | null) => ({ id: "bark" as const, name: "", about: "", verdict: "", checks: [], weight, score });
    expect(totalScore([layer(25, 80), layer(20, null), layer(25, 60), layer(30, 40)])).toBe(Math.round((80 * 25 + 60 * 25 + 40 * 30) / 80));
    expect(totalScore([layer(25, null)])).toBeNull();
  });
  it("tell a living project from an abandoned one", () => {
    const [express, request] = [analyse(example("express")), analyse(example("request"))];
    expect(express.score).toBeGreaterThan(85);
    expect(request.score).toBeLessThan(65);
    expect(request.overview.join(" ")).toContain("Its authors have given up the npm package");
    expect(request.layers[1].verdict).toBe("Nobody has worked on it for 6 years.");
    expect(express.layers.flatMap(({ checks }) => checks).every(({ points, of }) => points >= 0 && points <= of)).toBe(true);
  });
  it("leave out the living layer and the advice for an archived project", () => {
    const facts = student();
    const archived = analyse({ ...facts, repo: { ...facts.repo, isArchived: true } });
    expect(archived.layers[1].score).toBeNull();
    expect(archived.steps).toEqual([]);
  });
  it("do not judge an empty repository", () => {
    const empty = analyse(student({ tree: { files: [], submodules: [], isCut: false }, files: {}, commits: [], languages: {}, dependencies: [], history: { source: "none", firstWeek: 0, weeks: [], people: [], hasLines: false } }));
    expect(empty.score).toBeNull();
    expect(empty.overview).toHaveLength(1);
  });
});

describe("Markdown", () => {
  it("cannot be broken by text from the repository", () => {
    const facts = student();
    const text = toMarkdown(analyse({ ...facts, repo: { ...facts.repo, description: "<img src=x onerror=alert(1)> [click](https://evil.example) | `code`" } }));
    // Inside a fence it is plain text. Everywhere else every special sign needs its backslash.
    const outside = text.replace(/^(`{3,})\n[\s\S]*?^\1$/gm, "");
    expect(outside).toContain("\\<img");
    expect(outside).not.toMatch(/(?<!\\)<img|(?<!\\)\[click/);
    expect(text).toContain("# maya-example/todo-app");
    expect(text).toContain("## What to do next");
  });
  it("keeps files with code fences in one piece", () => expect(toMarkdown(analyse(student()))).toMatch(/````\n# todo-app/));
  it("writes a badge with its date", () => expect(badgeLine(analyse(example("express")))).toMatch(/^\[!\[Heartwood: \d+ of 100, 24 December 2026\]\(https:\/\/img\.shields\.io\/badge\/Heartwood-\d+%20of%20100-14342A\)\]\(https:\/\/heartwood-repo\.vercel\.app\/r\/expressjs\/express\)$/));
});
