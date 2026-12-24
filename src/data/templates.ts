/** Ready files that visitors can copy into their project. Plain text with the details of the project filled in. */

export interface Details {
  owner: string;
  name: string;
  description: string;
  year: number;
  branch: string;
  language: string | null;
  manager: "npm" | "pnpm" | "yarn" | "bun" | "uv" | "poetry" | "pip" | null;
  scripts: Record<string, string>;
  packageName: string | null;
  licence: string | null;
  hasTests: boolean;
}

export const mitLicence = ({ owner, year }: Details) => `MIT License

Copyright (c) ${year} ${owner}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;

const isNode = ({ manager }: Details) => manager === "npm" || manager === "pnpm" || manager === "yarn" || manager === "bun";
const isPython = ({ manager, language }: Details) => manager === "uv" || manager === "poetry" || manager === "pip" || language === "Python";

/** The commands to get the project running, as far as its files give them away. */
export function startCommands(details: Details): string[] {
  const { owner, name, manager, scripts } = details;
  const clone = [`git clone https://github.com/${owner}/${name}.git`, `cd ${name}`];
  if (isNode(details)) return [...clone, `${manager} install`, ...(scripts.dev ? [`${manager} run dev`] : scripts.start ? [`${manager} start`] : [])];
  if (manager === "uv") return [...clone, "uv sync"];
  if (manager === "poetry") return [...clone, "poetry install"];
  if (isPython(details)) return [...clone, "python -m venv .venv", "source .venv/bin/activate   # on Windows: .venv\\Scripts\\activate", "pip install -r requirements.txt"];
  if (details.language === "Go") return [...clone, "go run ."];
  if (details.language === "Rust") return [...clone, "cargo run"];
  return clone;
}

const installPackage = ({ packageName, manager }: Details) => (packageName ? (manager === "uv" || manager === "poetry" || manager === "pip" ? `pip install ${packageName}` : `npm install ${packageName}`) : null);

export const readmeParts: Record<string, (details: Details) => string> = {
  what: ({ name, description }) => `# ${name}\n\n${description || "[One sentence: what it does and who it is for.]"}\n`,
  look: () => "![What it looks like](docs/screenshot.png)\n",
  start: (details) => `## Get started\n\n\`\`\`bash\n${(installPackage(details) ? [installPackage(details)] : startCommands(details)).join("\n")}\n\`\`\`\n`,
  use: ({ language }) => `## How to use it\n\n\`\`\`${language === "Python" ? "python" : language === "TypeScript" ? "ts" : language === "JavaScript" ? "js" : (language ?? "text").toLowerCase()}\n[A short example that works when somebody copies it.]\n\`\`\`\n`,
  help: () => "## Contributing\n\nIdeas and pull requests are welcome. Please open an issue first for larger changes.\n",
  licence: ({ licence }) => `## Licence\n\n${licence && licence !== "Other" ? `[${licence}](LICENSE)` : "[MIT](LICENSE)"}\n`,
};

export const fullReadme = (details: Details) => ["what", "look", "start", "use", "help", "licence"].map((id) => readmeParts[id](details)).join("\n");

export function ciWorkflow(details: Details): string {
  const { manager, scripts, branch, language, hasTests } = details;
  const head = `name: Checks

on:
  push:
    branches: [${branch}]
  pull_request:

permissions:
  contents: read

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
`;
  if (isNode(details)) {
    const run = (name: string) => `      - run: ${manager} ${name === "test" && manager !== "bun" ? "test" : `run ${name}`}\n`;
    const steps = ["lint", "typecheck", "test", "build"].filter((name) => scripts[name] && !/no test specified/.test(scripts[name])).map(run).join("");
    if (manager === "bun") return `${head}      - uses: oven-sh/setup-bun@v2\n      - run: bun install --frozen-lockfile\n${steps}`;
    return `${head}${manager === "pnpm" ? "      - uses: pnpm/action-setup@v6\n        with:\n          version: latest\n" : ""}      - uses: actions/setup-node@v7
        with:
          node-version: lts/*
          cache: ${manager}
      - run: ${manager === "npm" ? "npm ci" : `${manager} install --frozen-lockfile`}
${steps || "      # Add a test script to package.json, then turn this line on:\n      # - run: npm test\n"}`;
  }
  if (isPython(details)) {
    return `${head}      - uses: actions/setup-python@v7
        with:
          python-version: "3.x"
      - run: pip install ruff${hasTests ? " pytest" : ""}
      - run: ${manager === "pip" && !details.packageName ? "pip install -r requirements.txt" : "pip install ."}
      - run: ruff check .
${hasTests ? "      - run: pytest\n" : "      # Write a first test, then turn this line on:\n      # - run: pytest\n"}`;
  }
  if (language === "Go") return `${head}      - uses: actions/setup-go@v7\n        with:\n          go-version-file: go.mod\n      - run: go vet ./...\n      - run: go test ./...\n`;
  if (language === "Rust") return `${head}      - run: cargo test\n      - run: cargo clippy -- -D warnings\n`;
  if (language === "Java" || language === "Kotlin") return `${head}      - uses: actions/setup-java@v6\n        with:\n          distribution: temurin\n          java-version: 21\n      - run: ./mvnw --batch-mode verify\n`;
  return `${head}      # Put the command that checks your project here:\n      - run: echo "Replace me with your tests"\n`;
}

export function gitignore(details: Details): string {
  const parts = ["# Private settings\n.env\n.env.*\n!.env.example", "# Files of your computer and editor\n.DS_Store\nThumbs.db\n.idea/\n.vscode/*\n!.vscode/extensions.json", "# Logs\n*.log"];
  if (isNode(details)) parts.unshift("# Packages and builds\nnode_modules/\ndist/\nbuild/\n.next/\ncoverage/");
  if (isPython(details)) parts.unshift("# Python\n__pycache__/\n*.pyc\n.venv/\nvenv/\ndist/\n*.egg-info/\n.pytest_cache/\n.ruff_cache/");
  if (details.language === "Go") parts.unshift("# Builds\nbin/\n*.exe\n*.test\n*.out");
  if (details.language === "Rust") parts.unshift("# Builds\ntarget/");
  if (details.language === "Java" || details.language === "Kotlin") parts.unshift("# Builds\ntarget/\nbuild/\n*.class\n.gradle/");
  return `${parts.join("\n\n")}\n`;
}

export const securityPolicy = ({ owner, name }: Details) => `# Security

## Report a problem in private

Please do not open a public issue for a security problem.
Use the private form instead: https://github.com/${owner}/${name}/security/advisories/new

Tell us what you found, how to repeat it and what somebody could do with it.
You will get an answer within [7] days.

## Supported versions

Only the newest version gets security fixes.
`;

export const contributingGuide = (details: Details) => `# How to help

Thank you for your interest in ${details.name}.

- **Found a mistake?** Open an issue with the steps to see it.
- **Have an idea?** Open an issue first, so nobody does the same work twice.
- **Small fix?** Send a pull request right away.

## Set it up

\`\`\`bash
${startCommands(details).join("\n")}
\`\`\`

## Before you send a pull request

- Keep it to one topic.
- Say what changed and why.
${details.scripts.test ? `- Run \`${details.manager} test\`.\n` : ""}`;

export const bugForm = `name: Something is broken
description: Tell us what went wrong
labels: [bug]
body:
  - type: textarea
    id: what
    attributes:
      label: What happened?
      description: What did you do, what did you expect, and what did you see?
    validations:
      required: true
  - type: textarea
    id: steps
    attributes:
      label: Steps to see it
      placeholder: |
        1. Open ...
        2. Click ...
  - type: input
    id: version
    attributes:
      label: Version and system
`;

export const dependabot = (details: Details) => `version: 2
updates:
  - package-ecosystem: ${isNode(details) ? "npm" : details.manager === "uv" ? "uv" : isPython(details) ? "pip" : details.language === "Go" ? "gomod" : details.language === "Rust" ? "cargo" : "github-actions"}
    directory: /
    schedule:
      interval: monthly
    groups:
      everything:
        patterns: ["*"]
`;

export function firstTest(details: Details): { path: string; content: string } | null {
  if (isNode(details)) return { path: "test/first.test.js", content: `// Runs with "node --test". No package needed.\nimport assert from "node:assert/strict";\nimport { test } from "node:test";\n// import { add } from "../src/add.js";\n\ntest("replace me with something your project promises", () => {\n  assert.equal(1 + 1, 2);\n});\n` };
  if (isPython(details)) return { path: "tests/test_first.py", content: `# Runs with "pytest".\n# from ${(details.packageName ?? details.name).replace(/-/g, "_")} import something\n\n\ndef test_replace_me_with_something_your_project_promises():\n    assert 1 + 1 == 2\n` };
  if (details.language === "Go") return { path: "main_test.go", content: `package main\n\nimport "testing"\n\nfunc TestReplaceMe(t *testing.T) {\n\tif 1+1 != 2 {\n\t\tt.Fatal("something is wrong with the world")\n\t}\n}\n` };
  return null;
}

export const editorconfig = `root = true

[*]
charset = utf-8
end_of_line = lf
insert_final_newline = true
trim_trailing_whitespace = true
indent_style = space
indent_size = 2

[*.py]
indent_size = 4

[{Makefile,*.go}]
indent_style = tab
`;

export const changelog = `# Changelog

What changed in each version, for people who use it. The newest one is at the top.

## [Unreleased]

### Added

### Changed

### Fixed
`;
