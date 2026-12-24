import type { Facts } from "../facts";
import { count, duration, list, number, share, size as showSize } from "../words";
import type { PackageRow } from "./packages";
import { worst } from "./packages";
import { uses, type Profile } from "./profile";
import type { Pulse } from "./pulse";
import type { ReadmeReport } from "./readme";
import type { Finding } from "./security";

/**
 * The questions the report asks, and the points for each answer. A question that does not fit the project is left out (null),
 * so a student's first project is not marked down for missing a security policy.
 */

export interface Check {
  id: string;
  title: string;
  points: number;
  of: number;
  found: string;
}

type Maybe = Check | null;

function check(id: string, title: string, of: number, part: number, found: string): Check {
  return { id, title, of, points: Math.round(of * Math.min(1, Math.max(0, part)) * 10) / 10, found };
}

const has = (facts: Facts, pattern: RegExp) => facts.tree.files.find(([path]) => pattern.test(path))?.[0] ?? null;
const SHARED = "The organisation has one for all its projects";
const listSome = (names: string[], most: number) => (names.length > most ? `${names.slice(0, most).join(", ")} and ${names.length - most} more` : list(names));
const DAY_LIMITS: [days: number, part: number][] = [[30, 1], [90, 0.88], [180, 0.7], [365, 0.42], [730, 0.2]];

/* ------------------------------------------------- Bark: the first impression */

export function barkChecks(facts: Facts, { size, kind }: Profile, readme: ReadmeReport): Maybe[] {
  const { repo } = facts;
  const licenceFile = has(facts, /^(?:licen[cs]e|copying|unlicense)[\w.-]*$/i);
  const guide = has(facts, /^(?:\.github\/|docs\/)?contributing(?:\.\w+)?$/i) ?? (facts.files["org:CONTRIBUTING.md"] ? SHARED : null);
  const conduct = has(facts, /^(?:\.github\/|docs\/)?code[-_]of[-_]conduct/i) ?? (facts.files["org:CODE_OF_CONDUCT.md"] ? SHARED : /code of conduct/i.test(facts.files[readme.path ?? ""] ?? "") ? "The README links to one" : null);
  return [
    check("readme", "README", 50, readme.score / 100, readme.path ? `${readme.score} of 100 points. The parts are listed below.` : "There is none."),
    repo.licence && repo.licence !== "Other"
      ? check("licence", "Licence", 22, 1, `${repo.licence}. Everybody knows what is allowed.`)
      : check("licence", "Licence", 22, repo.licence || licenceFile ? 0.65 : 0, repo.licence || licenceFile ? "There is a licence, but GitHub does not recognise the text. People have to read it closely." : "There is none. Without it, nobody is really allowed to use, change or share this."),
    check("about", "One line on GitHub", 10, repo.description.length >= 15 ? 1 : repo.description ? 0.6 : 0, repo.description ? "There is a short description." : "The description is empty, so search results say nothing about it."),
    check("topics", "Topics", 8, repo.topics.length >= 3 ? 1 : repo.topics.length ? 0.6 : 0, repo.topics.length ? `${listSome(repo.topics, 5)}.` : "None. Topics help people to find it."),
    size === "personal" || kind === "empty" ? null : check("contributing", "Guide for helpers", 6, guide ? 1 : readme.parts.some(({ id, points }) => id === "help" && points > 0) ? 0.6 : 0, guide ? `${guide}.` : "There is no contributing file."),
    size === "public" ? check("conduct", "Code of conduct", 4, conduct ? 1 : 0, conduct ? `${conduct}.` : "None found.") : null,
  ];
}

/* ------------------------------------------------- Living layer: what happens now */

export function livingChecks(facts: Facts, { size, kind }: Profile, pulse: Pulse): Maybe[] {
  if (facts.repo.isArchived || pulse.daysSinceWork === null) return [];
  const { daysSinceWork, recentCommits, recentPeople, releases, answers, carriers, messages } = pulse;
  const fresh = DAY_LIMITS.find(([days]) => daysSinceWork <= days)?.[1] ?? 0;
  const { last, daysSinceLast, total } = releases;
  // After a release without any later work there is nothing to release.
  const isWaiting = daysSinceLast - daysSinceWork > 60;
  const releasePart = !last ? 0 : !isWaiting || daysSinceLast <= 183 ? 1 : daysSinceLast <= 365 ? 0.75 : daysSinceLast <= 730 ? 0.4 : 0.15;
  const answered = answers ? answers.answered / answers.looked : 0;
  // After two silent years, good releases and tidy messages only tell about the past.
  const isOver = daysSinceWork > 730;
  return [
    check("fresh", "Recent work", size === "personal" ? 15 : 30, fresh, recentCommits ? `${count(recentCommits, "commit")}${recentPeople ? ` by ${count(recentPeople, "person", "people")}` : ""} in the last three months. The newest one is ${duration(daysSinceWork)} old.` : `The newest commit is ${duration(daysSinceWork)} old.`),
    !isOver && (kind === "library" || kind === "tool") ? check("releases", "Releases", 15, releasePart, last ? `${count(total, "release")}. The newest is ${last.tag}, ${duration(daysSinceLast)} ago${isWaiting && daysSinceLast > 183 ? ", and there is newer work that is not released" : ""}.` : "None. People cannot tell which version is safe to use.") : null,
    answers ? check("answers", "Answers", 20, answered * 1.1, `${share(answers.answered, answers.looked)}% of the last ${answers.looked} issues and pull requests got a comment or were closed.${answers.medianDays === null ? "" : ` Half of the closed ones were closed within ${answers.medianDays < 1 ? "a day" : duration(Math.ceil(answers.medianDays))}.`}`) : null,
    isOver || size === "personal" || carriers.total < 10 ? null : check("carriers", "People who carry it", 20, carriers.names.length >= 3 ? 1 : carriers.names.length === 2 ? 0.7 : 0.35, `${carriers.names.length === 1 ? `${carriers.names[0]} made` : `${carriers.names.length <= 3 ? list(carriers.names) : `${carriers.names.length} people`} made`} half of the commits${carriers.isLastYear ? " of the last year" : ""}.${carriers.names.length === 1 ? " If that person stops, much of the work stops." : ""}`),
    !isOver && messages.looked >= 5 ? check("messages", "Commit messages", 15, (messages.clear / messages.looked) * 1.08, `${messages.clear} of the last ${messages.looked} say what changed.${messages.unclear.length ? ` These do not: ${list(messages.unclear.slice(0, 3).map((text) => `“${text}”`))}.` : ""}`) : null,
  ];
}

/* ------------------------------------------------- Sapwood: code and order */

const JUNK: [pattern: RegExp, name: string][] = [
  [/(?:^|\/)node_modules\//, "node_modules"],
  [/(?:^|\/)__pycache__\/|\.pyc$/, "__pycache__"],
  [/(?:^|\/)\.DS_Store$/, ".DS_Store"],
  [/(?:^|\/)Thumbs\.db$/i, "Thumbs.db"],
  [/(?:^|\/)(?:\.?venv|env)\/(?:lib|Lib|bin|Scripts)\//, "a Python environment"],
  [/^\.idea\//, ".idea"],
  [/(?:^|\/)\.next\//, ".next"],
  [/(?:^|\/)npm-debug\.log|\.log$/, "log files"],
  [/^(?:build|target|out)\/.+\.(?:class|o|obj|exe|dll|jar)$/, "compiled files"],
];

export const findJunk = (facts: Facts) => JUNK.filter(([pattern]) => has(facts, pattern)).map(([, name]) => name);

export function findCi(facts: Facts): { name: string; part: number; found: string } | null {
  const workflows = Object.entries(facts.files).filter(([path]) => path.startsWith(".github/workflows/"));
  const names = facts.tree.files.filter(([path]) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(path));
  if (names.length) {
    const runsTests = workflows.some(([, text]) => /\b(?:npm (?:run )?(?:test|t\b|ci-test)|(?:pnpm|yarn|bun)(?: run)? (?:test|check|vitest|jest)|pytest|tox|nox|unittest|go test|cargo (?:test|nextest)|vitest|jest|mocha|rspec|phpunit|mvn .*(?:test|verify)|gradle\w* .*(?:test|check|build)|dotnet test|ctest|make (?:test|check)|flutter test|npm run (?:lint|check|coverage|test[\w:-]*))/i.test(text));
    return { name: "GitHub Actions", part: runsTests ? 1 : 0.6, found: runsTests ? "GitHub Actions is set up to run the checks." : "GitHub Actions is set up, but I did not see that it runs tests." };
  }
  const others: [RegExp, string][] = [[/^\.travis\.yml$/, "Travis CI"], [/^\.circleci\//, "CircleCI"], [/^azure-pipelines/, "Azure Pipelines"], [/^\.gitlab-ci\.yml$/, "GitLab CI"], [/^Jenkinsfile/, "Jenkins"], [/^\.?appveyor\.yml$/, "AppVeyor"], [/^\.drone\.yml$/, "Drone"]];
  const other = others.find(([pattern]) => has(facts, pattern));
  return other ? { name: other[1], part: 0.7, found: `There is a set-up for ${other[1]}. From here I cannot see if it still runs.` } : null;
}

export function findStyleTools(facts: Facts): string[] {
  const { dependencies } = facts;
  const tools: [name: string, pattern: RegExp, packages: string[]][] = [
    ["ESLint", /(?:^|\/)(?:\.eslintrc(?:\.\w+)?|eslint\.config\.\w+)$/, ["eslint"]],
    ["Prettier", /(?:^|\/)(?:\.prettierrc(?:\.\w+)?|prettier\.config\.\w+)$/, ["prettier"]],
    ["Biome", /(?:^|\/)biome\.jsonc?$/, ["@biomejs/biome"]],
    ["standard", /^$/, ["standard", "xo"]],
    ["oxlint", /(?:^|\/)\.?oxlintrc\.json$/, ["oxlint"]],
    ["Ruff", /(?:^|\/)\.?ruff\.toml$/, ["ruff"]],
    ["Flake8", /(?:^|\/)\.flake8$/, ["flake8"]],
    ["Black", /^$/, ["black"]],
    ["Pylint", /(?:^|\/)\.?pylintrc$/, ["pylint"]],
    ["golangci-lint", /(?:^|\/)\.golangci\.ya?ml$/, []],
    ["rustfmt", /(?:^|\/)\.?rustfmt\.toml$/, []],
    ["RuboCop", /(?:^|\/)\.rubocop\.yml$/, ["rubocop"]],
    ["PHP CS Fixer", /(?:^|\/)\.?(?:php-cs-fixer|phpcs)[\w.]*$/, ["squizlabs/php_codesniffer", "laravel/pint"]],
    ["pre-commit", /^\.pre-commit-config\.yaml$/, ["pre-commit"]],
  ];
  const python = facts.files["pyproject.toml"] ?? "";
  return tools.filter(([name, pattern, packages]) => has(facts, pattern) || uses(dependencies, ...packages) || (name === "Ruff" && /^\[tool\.ruff/m.test(python)) || (name === "Black" && /^\[tool\.black/m.test(python))).map(([name]) => name);
}

export function sapwoodChecks(facts: Facts, profile: Profile): Maybe[] {
  const { kind, size, sources, tests, registry, language } = profile;
  const isReading = kind === "documents" || kind === "list" || kind === "empty";
  const junk = findJunk(facts);
  const heavy = facts.tree.files.filter(([, bytes]) => bytes > 5 * 1024 * 1024).sort(([, a], [, b]) => b - a);
  const ci = findCi(facts);
  const style = findStyleTools(facts);
  const ratio = sources.length ? tests.length / sources.length : 0;
  const typescript = (facts.languages.TypeScript ?? 0) / Math.max(1, (facts.languages.TypeScript ?? 0) + (facts.languages.JavaScript ?? 0));
  const typed = registry === "npm" && (facts.languages.TypeScript ?? 0) + (facts.languages.JavaScript ?? 0) > 0
    ? typescript > 0.5 ? { part: 1, found: `${Math.round(typescript * 100)}% of the scripts are TypeScript.` } : has(facts, /\.d\.ts$/) || /"types"\s*:/.test(facts.files["package.json"] ?? "") ? { part: 0.7, found: "JavaScript with type descriptions." } : { part: 0, found: "JavaScript without types. Editors can help less." }
    : language === "Python"
      ? has(facts, /(?:^|\/)(?:mypy\.ini|py\.typed|pyrightconfig\.json)$/) || /^\[tool\.(?:mypy|pyright|ty)/m.test(facts.files["pyproject.toml"] ?? "") || uses(facts.dependencies, "mypy", "pyright") ? { part: 1, found: "Python types are checked." } : { part: 0, found: "No type checker for Python found." }
      : null;
  const locks = facts.tree.files.filter(([path]) => /^(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|uv\.lock|poetry\.lock|Pipfile\.lock|pdm\.lock|Cargo\.lock|go\.sum|composer\.lock|Gemfile\.lock|deno\.lock)$/.test(path)).map(([path]) => path);
  const rootCode = sources.filter(([path]) => !path.includes("/") && !/config|rc\.\w+$|^setup\.py$|^gulpfile|^Gruntfile/i.test(path)).length;
  return [
    isReading ? null : check("tests", "Tests", 24, tests.length === 0 ? 0 : ratio >= 0.25 ? 1 : ratio >= 0.1 ? 0.85 : 0.6, tests.length ? `${count(tests.length, "test file")} for ${count(sources.length, "source file")}.` : "No tests found. Every change is a guess."),
    isReading ? null : check("ci", "Automatic checks", 18, ci?.part ?? 0, ci?.found ?? "None. A mistake is only found when somebody runs into it."),
    isReading ? null : check("style", "One style for the code", 10, style.length ? 1 : has(facts, /^\.editorconfig$/) ? 0.5 : 0, style.length ? `${list(style)}.` : has(facts, /^\.editorconfig$/) ? "Only .editorconfig." : "No formatter or linter found."),
    typed && size !== "personal" && !isReading ? check("types", "Types", 8, typed.part, typed.found) : null,
    (kind === "app" || kind === "template") && facts.dependencies.length ? check("lock", "Lock file", 8, locks.length ? 1 : 0, locks.length ? `${locks[0]}, so everybody gets the same versions.` : "Missing. The project may work today and break tomorrow.") : null,
    isReading ? null : check("ignore", ".gitignore", 7, has(facts, /^\.gitignore$/) ? 1 : 0, has(facts, /^\.gitignore$/) ? "Yes." : "Missing. Private and generated files slip in easily."),
    check("clean", "Only files that belong here", 14, 1 - junk.length * 0.5, junk.length ? `These should not be in a repository: ${list(junk)}.` : "No leftovers found."),
    check("heavy", "No very large files", 5, heavy.length ? 0.3 : 1, heavy.length ? `${heavy[0][0]} has ${showSize(heavy[0][1])}${heavy.length > 1 ? `, and ${heavy.length - 1} more are over 5 MB` : ""}. Everybody has to download that.` : "Nothing over 5 MB."),
    isReading || sources.length < 9 ? null : check("home", "Code has its own folder", 6, rootCode / sources.length > 0.5 ? 0.3 : 1, rootCode / sources.length > 0.5 ? `${rootCode} code files lie at the top level.` : "The code is sorted into folders."),
  ];
}

/* ------------------------------------------------- Heartwood: what it stands on */

const HOLE_COST = { critical: 1, high: 0.5, medium: 0.25, unknown: 0.18, low: 0.1 };

export function heartwoodChecks(facts: Facts, { size, kind }: Profile, rows: PackageRow[], risks: Finding[]): Maybe[] {
  const checked = rows.filter(({ version }) => version);
  const known = rows.filter(({ facts: info }) => info?.latest);
  const holed = rows.filter(({ advisories }) => advisories.length);
  const cost = holed.reduce((sum, { advisories, item }) => sum + HOLE_COST[worst(advisories) ?? "unknown"] * (item.use === "develop" ? 0.3 : 1) * (advisories.every(({ fixIsAllowed }) => fixIsAllowed) ? 0.3 : 1), 0);
  const old = known.filter(({ behind }) => behind);
  const far = old.filter(({ behind }) => behind?.by === "major").length;
  const fresh = known.length ? known.reduce((sum, { behind }) => sum + (!behind ? 1 : behind.by !== "major" ? 0.8 : behind.steps === 1 ? 0.45 : 0.15), 0) / known.length : 0;
  const retired = rows.filter(({ facts: info }) => info?.retired);
  const secrets = risks.filter(({ kind: about }) => about === "secret");
  const automation = risks.filter(({ kind: about }) => about === "automation");
  const hasWorkflows = facts.tree.files.some(([path]) => path.startsWith(".github/workflows/"));
  const policy = has(facts, /^(?:\.github\/|docs\/)?security(?:\.\w+)?$/i) ?? (facts.files["org:SECURITY.md"] ? SHARED : null);
  const history = has(facts, /^(?:docs\/)?(?:changelog|changes|history|news|releases?)(?:\.\w+)?$/i);
  const holesText = () => {
    const eased = holed.filter(({ advisories }) => advisories.every(({ fixIsAllowed }) => fixIsAllowed));
    const which = eased.length < holed.length ? `For ${eased.length} of them` : eased.length === 1 ? "For this one" : "For all of them";
    return `${holed.length} of ${count(checked.length, "package")} ${holed.length === 1 ? "has" : "have"} a published problem.${eased.length ? ` ${which}, people who install the project today already get the repaired version.` : ""}`;
  };
  return [
    checked.length ? check("holes", "Known security problems", 30, 1 - cost, holed.length ? holesText() : `None in the ${count(checked.length, "package")} I could check.`) : null,
    known.length ? check("behind", "Packages are up to date", 16, fresh, old.length ? `${number(known.length - old.length)} of ${number(known.length)} can use the newest version.${far ? ` ${far} ${far === 1 ? "is" : "are"} at least one major version behind.` : ""}` : known.length === 1 ? "The only one can use the newest version." : `All ${known.length} can use the newest version.`) : null,
    known.length ? check("retired", "No retired packages", 10, 1 - retired.reduce((sum, { item }) => sum + (item.use === "develop" ? 0.25 : 0.55), 0), retired.length ? `${listSome(retired.map(({ item }) => item.name), 3)}: the authors no longer look after ${retired.length === 1 ? "it" : "them"}.` : "None of them is marked as retired.") : null,
    check("secrets", "Nothing private in public", 18, secrets.some(({ isSerious }) => isSerious) ? 0 : secrets.length ? 0.7 : 1, secrets.length ? `${count(secrets.length, "place")} to look at, see below.` : `Nothing found. I looked at ${facts.tree.isCut ? "the file names that GitHub sent" : "all file names"} and inside the settings and workflows.`),
    hasWorkflows ? check("automation", "Careful automation", 10, automation.some(({ isSerious }) => isSerious) ? 0.1 : automation.length ? 0.7 : 1, automation.length ? `${count(automation.length, "thing")} to look at, see below.` : "I found no risky settings in the workflows.") : null,
    size === "personal" || kind === "list" || kind === "empty" ? null : check("policy", "A way to report security problems", 8, policy ? 1 : 0, policy ? `${policy}.` : "There is no SECURITY file, so people do not know whom to tell in private."),
    (kind === "library" || kind === "tool") && size !== "personal" ? check("changelog", "History of changes", 6, history || facts.releases.length > 5 ? 1 : 0, history ? `${history}.` : facts.releases.length > 5 ? "The releases tell the story." : "No changelog found.") : null,
  ];
}
