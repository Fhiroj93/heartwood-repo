import { bugForm, changelog, ciWorkflow, contributingGuide, dependabot, type Details, editorconfig, firstTest, fullReadme, gitignore, mitLicence, readmeParts, securityPolicy } from "../../data/templates";
import type { Facts } from "../facts";
import { count, list } from "../words";
import { findJunk } from "./checks";
import type { Layer } from "./index";
import type { PackageRow } from "./packages";
import type { Profile } from "./profile";
import type { ReadmeReport } from "./readme";
import type { Finding } from "./security";
import type { StackItem } from "./stack";

/** The changes that help the most for the least work, each with what to do and, where possible, a finished file. */

export interface Step {
  id: string;
  title: string;
  why: string;
  /** A rough guess, for somebody who does it for the first time. */
  minutes: number;
  /** How many points the whole project would gain. */
  gain: number;
  todo: string[];
  file?: { path: string; content: string; isNew: boolean };
}

interface Material {
  facts: Facts;
  profile: Profile;
  layers: Layer[];
  readme: ReadmeReport;
  packages: PackageRow[];
  risks: Finding[];
  stack: StackItem[];
}

const inCode = (name: string) => `\`${name}\``;

export function nextSteps({ facts, profile, layers, readme, packages, risks, stack }: Material): Step[] {
  const { repo } = facts;
  if (repo.isArchived || profile.kind === "empty") return [];
  const details: Details = {
    owner: repo.owner,
    name: repo.name,
    description: repo.description,
    year: new Date(facts.takenAt).getUTCFullYear(),
    branch: repo.branch,
    language: profile.language,
    manager: profile.manager,
    scripts: profile.scripts,
    packageName: profile.packageName,
    licence: repo.licence,
    hasTests: profile.tests.length > 0,
  };
  const weights = layers.filter(({ score }) => score !== null).reduce((sum, { weight }) => sum + weight, 0);
  /** What the whole project gains when this question gets all its points. */
  const gainOf = (id: string): number => {
    for (const layer of layers) {
      const found = layer.checks.find((item) => item.id === id);
      if (!found || !weights) continue;
      const possible = layer.checks.reduce((sum, { of }) => sum + of, 0);
      return ((found.of - found.points) / possible) * (layer.weight / weights) * 100;
    }
    return 0;
  };
  const steps: Step[] = [];
  const add = (step: Omit<Step, "gain">, gain: number) => {
    if (gain > 0.15) steps.push({ ...step, gain });
  };
  const has = (pattern: RegExp) => facts.tree.files.some(([path]) => pattern.test(path));

  const leaked = risks.filter(({ kind, isSerious }) => kind === "secret" && isSerious);
  if (leaked.length) {
    const paths = leaked.map(({ where }) => where.split(", line")[0]);
    add({ id: "secrets", title: "Take private data out of the repository", why: "Programs search GitHub for keys all day. A real one can be misused within minutes.", minutes: 20, todo: [`Look at ${list([...new Set(paths)].slice(0, 3).map(inCode))}. Is anything in there real?`, "If yes, make new keys at the services they belong to and switch the old ones off. Do this first.", `Take the files out: ${inCode(`git rm --cached ${paths[0]}`)}, add them to .gitignore and commit.`, "The history still has the old version, so the old keys must stay switched off."] }, Math.max(4, gainOf("secrets")));
  }
  const holed = packages.filter(({ advisories }) => advisories.some(({ fixedIn, fixIsAllowed }) => fixedIn && !fixIsAllowed));
  const eased = packages.filter(({ advisories }) => advisories.length > 0 && advisories.every(({ fixIsAllowed }) => fixIsAllowed));
  if (holed.length) {
    const targets = holed.slice(0, 8).map(({ item, advisories }) => ({ ...item, version: advisories.map(({ fixedIn }) => fixedIn).filter(Boolean).at(-1) }));
    const from = (registry: string) => targets.filter((item) => item.registry === registry);
    const manager = profile.manager ?? "npm";
    const commands = [
      ...(from("npm").length ? [`${manager === "npm" || from("PyPI").length ? "npm install" : `${manager} add`} ${from("npm").map(({ name, version }) => `${name}@^${version}`).join(" ")}`] : []),
      ...(from("PyPI").length ? [`pip install ${from("PyPI").map(({ name, version }) => `"${name}>=${version}"`).join(" ")}`] : []),
    ];
    const others = targets.filter(({ registry }) => registry !== "npm" && registry !== "PyPI").map(({ name, version }) => `${name} to ${version}`);
    add({ id: "holes", title: `Update ${count(holed.length, "package")} with known security problems`, why: "The problems are public, so anybody can read how to use them.", minutes: 10 + holed.length * 4, todo: [...commands.map((command) => `Run ${inCode(command)}`), ...(others.length ? [`Move ${list(others)}.`] : []), "Run your tests, or click through the program once.", "Read the notes of the new version when the first number changed. Something may work differently."] }, gainOf("holes"));
  }
  if (eased.length && !holed.length) {
    const names = eased.map(({ item }) => item.name);
    const renew: Record<string, string> = { npm: "npm update", pnpm: "pnpm update", yarn: "yarn up", bun: "bun update", uv: "uv lock --upgrade-package", poetry: "poetry update", pip: "pip install --upgrade" };
    add({ id: "holes", title: `Move ${list(names.slice(0, 2))} to the repaired version`, why: "New installations are safe already. This makes sure that nobody keeps the old one.", minutes: 5, todo: [`Run ${inCode(`${renew[profile.manager ?? "npm"]} ${names[0]}`)}${names.length > 1 ? " and the same for the others" : ""}.`, "Run your tests and commit the change."] }, gainOf("holes"));
  }
  if (!readme.path || readme.score === 0) {
    add({ id: "readme", title: "Write a README", why: "It is the first and often the only thing visitors read.", minutes: 30, todo: ["Copy this file and fill in the parts in square brackets.", "Follow your own steps on another computer, or ask a friend to do it.", "Add one picture of the result."], file: { path: "README.md", content: fullReadme(details), isNew: true } }, gainOf("readme"));
  } else {
    const weak = readme.parts.filter(({ id, points, of }) => points < of * 0.7 && readmeParts[id]);
    if (weak.length) add({ id: "readme", title: `Fill ${weak.length === 1 ? "one gap" : `${weak.length} gaps`} in the README`, why: `Missing or thin: ${list(weak.map(({ title }) => title.toLowerCase()))}.`, minutes: 8 * weak.length + 4, todo: ["Copy the parts below into your README and fill in the square brackets.", "Try every command once before you save."], file: { path: readme.path, content: weak.map(({ id }) => readmeParts[id](details)).join("\n"), isNew: false } }, gainOf("readme") * 0.85);
  }
  if (readme.broken.length) add({ id: "links", title: `Repair ${count(readme.broken.length, "link")} in the README`, why: "A link that leads nowhere makes people doubt the rest.", minutes: 3 + readme.broken.length * 2, todo: [`These files do not exist: ${list(readme.broken.slice(0, 5).map(inCode))}.`, "Point the links to the right place, or take them out."] }, gainOf("readme") * 0.25 + 0.5);
  if (gainOf("licence") > 0 && !repo.forkOf) {
    const isUnclear = repo.licence !== null || has(/^(?:licen[cs]e|copying)/i);
    add({ id: "licence", title: isUnclear ? "Use the exact text of a known licence" : "Add a licence", why: isUnclear ? "GitHub does not recognise yours, so companies may not touch the project." : "Without one, all rights are reserved. Nobody may use your code, even if you want them to.", minutes: 3, todo: ["MIT is short and lets people do nearly everything. Compare others on choosealicense.com.", isUnclear ? "Put the unchanged text into the file LICENSE and move your own notes to the README." : "Check the name in the second line, then save the file at the top level."], file: { path: "LICENSE", content: mitLicence(details), isNew: !isUnclear } }, gainOf("licence"));
  }
  const test = firstTest(details);
  if (gainOf("tests") > 6) add({ id: "tests", title: profile.tests.length ? "Test the parts that matter most" : "Write a first test", why: "Then you can change things without fear of breaking others.", minutes: 25, todo: ["Pick the one function that must never be wrong.", "Write down what goes in and what should come out.", test ? "Start from this file and replace the example." : "Use the test tool that is usual for your language."], ...(test && !profile.tests.length ? { file: { ...test, isNew: true } } : {}) }, gainOf("tests") * 0.7);
  if (gainOf("ci") > 0) add({ id: "ci", title: "Let GitHub check every change", why: "Mistakes show up before they reach other people. It is free for public repositories.", minutes: 10, todo: ["Save this file. GitHub finds it by itself.", "Open the tab Actions and wait for the green tick.", profile.tests.length ? "If it turns red, read the last lines. They say what is missing." : "Add a first test as well, so there is something to check."], file: { path: ".github/workflows/checks.yml", content: ciWorkflow(details), isNew: true } }, gainOf("ci"));
  const junk = findJunk(facts);
  const needsIgnore = gainOf("ignore") > 0;
  const ignoreFile = { path: ".gitignore", content: gitignore(details), isNew: true };
  if (junk.length) {
    const target = junk[0].startsWith("a ") ? "venv" : junk[0] === "log files" ? "*.log" : junk[0];
    add({ id: "clean", title: `Remove ${list(junk.slice(0, 2))} from the repository`, why: "Machines make these files again. In the repository they only make it slow and noisy.", minutes: 6, todo: [needsIgnore ? "Save this .gitignore at the top level first." : "Add them to .gitignore first.", `Then take them out, but keep them on your computer: ${inCode(`git rm -r --cached ${target}`)}`, "Commit and push."], ...(needsIgnore ? { file: ignoreFile } : {}) }, gainOf("clean") + gainOf("ignore"));
  } else if (needsIgnore) {
    add({ id: "ignore", title: "Add a .gitignore", why: "It keeps private and generated files out of the repository.", minutes: 2, todo: ["Save this file at the top level.", "Files that are already in the repository stay there until you remove them."], file: ignoreFile }, gainOf("ignore"));
  }
  if (gainOf("about") + gainOf("topics") > 0) {
    const topics = [...new Set([profile.language, ...stack.filter(({ kind }) => kind !== "Automation and hosting" && kind !== "Build and style").map(({ name }) => name)].filter((name): name is string => Boolean(name)).map((name) => name.toLowerCase().replace(/\.js$/, "js").replace(/[^a-z\d]+/g, "-").replace(/^-|-$/g, "")))].filter((topic) => !repo.topics.includes(topic)).slice(0, 5);
    add({ id: "about", title: repo.description ? "Add topics on GitHub" : "Describe the project on GitHub", why: "Search and lists show only this line.", minutes: 2, todo: ["Open your repository and click the small gear next to About.", ...(repo.description ? [] : ["Write one sentence: what it does and for whom."]), ...(topics.length ? [`Topics that fit: ${list(topics)}.`] : ["Add three to five topics that people would search for."])] }, gainOf("about") + gainOf("topics"));
  }
  const loose = risks.filter(({ kind, isSerious }) => kind === "automation" && isSerious);
  if (loose.length) add({ id: "automation", title: "Close a gap in your workflows", why: loose[0].title + ".", minutes: 15, todo: loose.slice(0, 3).map(({ where, check }) => `${inCode(where)}: ${check}`) }, Math.max(1.5, gainOf("automation")));
  if (gainOf("policy") > 0) add({ id: "policy", title: "Say where to report security problems", why: "People who find a gap need a private way to tell you.", minutes: 4, todo: ["Save this file.", "Then open Settings, Security, and turn on private vulnerability reporting."], file: { path: "SECURITY.md", content: securityPolicy(details), isNew: true } }, gainOf("policy"));
  if (gainOf("contributing") > 0) add({ id: "contributing", title: "Write a short guide for helpers", why: "GitHub shows it to everybody who opens a first pull request.", minutes: 8, todo: ["Copy this file and check the commands."], file: { path: "CONTRIBUTING.md", content: contributingGuide(details), isNew: true } }, gainOf("contributing"));
  if (gainOf("lock") > 0) add({ id: "lock", title: "Commit the lock file", why: "Then everybody installs exactly the same versions.", minutes: 3, todo: [`Run ${inCode(`${profile.manager ?? "npm"} install`)}.`, "Commit the lock file it writes, and take its name out of .gitignore if it is there."] }, gainOf("lock"));
  if (gainOf("style") > 0) add({ id: "style", title: "Agree on one style for the code", why: "Then changes show what changed, not who moved a space.", minutes: 10, todo: ["Start with this file. Most editors read it by themselves.", profile.registry === "PyPI" ? `Then add Ruff: ${inCode("pip install ruff")} and ${inCode("ruff format .")}` : profile.registry === "npm" ? `Then add Prettier: ${inCode("npx prettier . --write")}` : "Then add the formatter that is usual for your language."], file: { path: ".editorconfig", content: editorconfig, isNew: !has(/^\.editorconfig$/) } }, gainOf("style"));
  const retired = packages.filter(({ facts: info, item }) => info?.retired && item.use !== "develop");
  if (retired.length) add({ id: "retired", title: `Replace ${list(retired.slice(0, 2).map(({ item }) => item.name))}`, why: `The authors wrote: “${retired[0].facts?.retired?.slice(0, 120)}”`, minutes: 40 * retired.length, todo: ["Read the message. It often names the package to use instead.", "Change one place, run it, then change the rest."] }, gainOf("retired"));
  const old = packages.filter(({ behind, advisories }) => behind?.by === "major" && !advisories.length);
  if (old.length) add({ id: "behind", title: `Move ${count(old.length, "package")} to a new major version`, why: "The longer you wait, the larger the step gets.", minutes: 15 * Math.min(8, old.length), todo: [`Begin with one: ${old.slice(0, 4).map(({ item, facts: info }) => `${item.name} ${item.wanted} to ${info?.latest}`).join(", ")}.`, "Read “breaking changes” in its release notes.", "Let a robot do the small ones. This file turns on Dependabot."], ...(has(/^\.github\/dependabot\.ya?ml$|renovate/) ? {} : { file: { path: ".github/dependabot.yml", content: dependabot(details), isNew: true } }) }, gainOf("behind"));
  if (gainOf("releases") > 0) add({ id: "releases", title: "Publish a release", why: "People can then choose a version they trust and see what is new.", minutes: 8, todo: ["Open Releases on GitHub and click “Draft a new release”.", "Make a tag such as v1.0.0, and let GitHub write the notes.", "Correct them by hand. One sentence for each change is enough."] }, gainOf("releases"));
  if (gainOf("changelog") > 0) add({ id: "changelog", title: "Start a changelog", why: "Users want to know what an update will change for them.", minutes: 6, todo: ["Save this file and add one line with every change from now on."], file: { path: "CHANGELOG.md", content: changelog, isNew: true } }, gainOf("changelog"));
  if (gainOf("messages") > 0.8) add({ id: "messages", title: "Write commit messages that say what changed", why: "In half a year you will search for the change that broke something.", minutes: 1, todo: ["Finish this sentence: “If I use this commit, it will …”", "Example: “Show an error when the file is empty” instead of “fix”."] }, gainOf("messages") * 0.8);
  if (profile.size !== "personal" && facts.repo.hasIssues && !has(/^\.github\/issue_template/i) && !repo.ownedByTeam) add({ id: "form", title: "Add a form for bug reports", why: "You get the steps to repeat a problem without asking for them.", minutes: 3, todo: ["Save this file. GitHub shows the form when somebody opens an issue."], file: { path: ".github/ISSUE_TEMPLATE/bug.yml", content: bugForm, isNew: true } }, 0.6);

  // Much effect for little time comes first. A real danger always does.
  const rank = ({ id, gain, minutes }: Step) => (id === "secrets" ? 1000 : gain / Math.sqrt(minutes + 6));
  return steps.sort((a, b) => rank(b) - rank(a)).slice(0, 10);
}

/** Opens GitHub's own editor with the file already filled in. Very long files do not fit into an address. */
export function editLink({ owner, name, branch }: Facts["repo"], file: NonNullable<Step["file"]>): string | null {
  if (!file.isNew) return null;
  const link = `https://github.com/${owner}/${name}/new/${encodeURIComponent(branch)}?filename=${encodeURIComponent(file.path)}&value=${encodeURIComponent(file.content)}`;
  return link.length < 7500 ? link : null;
}
