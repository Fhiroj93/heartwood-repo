import { count, list, number } from "../words";
import type { Kind, Size } from "./profile";

/**
 * Reads a README the way a newcomer does, and gives points for what they need. The text is only searched, never shown as HTML.
 * Every repeat in a pattern has an upper limit, so that a text made to trap the reader cannot stop the page.
 */

export interface ReadmePart {
  id: string;
  title: string;
  points: number;
  of: number;
  found: string;
}

export interface ReadmeReport {
  path: string | null;
  score: number;
  parts: ReadmePart[];
  words: number;
  /** Links to files of the repository that do not exist. */
  broken: string[];
}

interface Outline {
  headings: { level: number; text: string }[];
  code: { language: string; text: string }[];
  images: string[];
  links: string[];
  /** The text without code, pictures and markup. */
  prose: string;
  firstSentence: string;
}

const BADGE = /shields\.io|badge|badgen|travis-ci|codecov|coveralls|circleci\.com|david-dm|nodei\.co|goreportcard|deepscan|appveyor|snyk\.io|bestpractices|isitmaintained|opencollective\.com\/.*svg|gitter|npm\.im|fossa|codacy|codeclimate|sonarcloud|readthedocs\.org\/projects/i;
const COMMAND = /(?:^|\n)\s*\$ \S|(?:^|\n)\s*(?:[$>#]\s*)?(?:sudo\s+)?(?:npm|pnpm|yarn|bun|npx|bunx|pip3?|pipx|uvx?|poetry|conda|brew|apt(?:-get)?|dnf|pacman|choco|winget|scoop|cargo|go\s+(?:install|get|run|build)|gem|bundle|composer|docker(?:\s+compose|-compose)?|git\s+clone|make|cmake|mvn|\.\/\w+|gradle|dotnet|python3?|node|deno|flutter|pod|curl|wget|helm|kubectl)\s+\S/i;
const INSTALL_ONLY = /^\s*(?:[$>#]\s*)?(?:sudo\s+)?(?:(?:npm|pnpm|yarn|bun)\s+(?:i|install|add|init|run|test|start|create)|yarn$|npx|pip3?\s+install|python3?\s+-m\s+(?:pip|venv)|uv\s+(?:add|sync|pip)|poetry\s+(?:add|install)|brew|apt|cargo\s+(?:install|add|build)|go\s+(?:get|install)|gem\s+install|bundle|composer|docker|git\s+clone|cd\s|make|mkdir|cp\s|source\s|export\s|#|$)/i;

/** Turns reStructuredText into something close to Markdown, so that one reader is enough. */
function fromRst(text: string): string {
  return text
    .replace(/^(.+)\n([=\-~^"'*+#`])\2{2,}\s*$/gm, (_, title: string, sign: string) => `${sign === "=" ? "#" : "##"} ${title}`)
    .replace(/^\.\.\s+(?:code-block|code|sourcecode)::[ \t]*(\w*)[^\n]*\n((?:[ \t]*\n|[ \t]+[^\n]+(?:\n|$))+)/gm, (_, language: string, body: string) => `\n\`\`\`${language}\n${body}\n\`\`\`\n`)
    .replace(/^\.\.\s+(?:\|[^|]+\|\s+)?(?:image|figure)::\s*(\S+).*$/gm, "![]($1)")
    .replace(/`([^`<\n]{1,300}?)\s{0,9}<([^<>\n]{1,900})>`__?/g, "[$1]($2)")
    .replace(/^\.\.\s+_([^:]+):\s*(\S+)$/gm, "[$1]($2)");
}

const withoutComments = (text: string) =>
  text
    .split("<!--")
    .map((part, index) => (index === 0 ? part : part.includes("-->") ? part.slice(part.indexOf("-->") + 3) : ""))
    .join("");

export function outline(path: string, source: string): Outline {
  let text = withoutComments(source.replace(/\r\n?/g, "\n"));
  if (/\.rst$/i.test(path)) text = fromRst(text);
  const code: Outline["code"] = [];
  text = text.replace(/^([ \t]*)(`{3,}|~{3,})[ \t]*([^\n`]*)\n([\s\S]*?)(?:^[ \t]*\2[`~]*[ \t]*$|$(?![\s\S]))/gm, (_, _indent, _fence, info: string, body: string) => {
    code.push({ language: info.trim().split(/[\s{,]/)[0], text: body });
    return "\n";
  });
  const images = [...text.matchAll(/!\[[^\][]{0,400}\]\(\s{0,9}<?([^)\s>]{1,900})/g), ...text.matchAll(/<(?:img|video|source)\b[^<>]{0,600}?\bsrc\s{0,9}=\s{0,9}["']([^"']{1,900})/gi)].map(([, address]) => address);
  // Pictures wrapped in a link belong to the pictures.
  const references = new Map([...text.matchAll(/^\s{0,3}\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s|$)/gm)].map(([, name, address]) => [name.toLowerCase(), address]));
  for (const [, alt, name] of text.matchAll(/!\[([^\][]{0,400})\]\[([^\]]{0,200})\]/g)) images.push(references.get((name || alt).toLowerCase()) ?? "");
  const links = [...text.matchAll(/(?<!!)\[(?:[^\][]|\[[^\][]{0,200}\](?:\([^)]{0,600}\))?){0,400}\]\(\s{0,9}<?([^)\s>]{1,900})/g), ...text.matchAll(/<a\b[^<>]{0,600}?\bhref\s{0,9}=\s{0,9}["']([^"']{1,900})/gi)].map(([, address]) => address).concat([...references.values()]);

  const headings = [...text.matchAll(/^ {0,3}(#{1,6})[ \t]+(.+?)[ \t#]*$|^(?![ \t]*[-*>|])(.+)\n(=+|-{3,})[ \t]*$|<h([1-6])[^<>]{0,300}>([\s\S]{0,900}?)<\/h\5>/gim)].map((match) =>
    match[1] ? { level: match[1].length, text: plain(match[2]) } : match[3] ? { level: match[4][0] === "=" ? 1 : 2, text: plain(match[3]) } : { level: Number(match[5]), text: plain(match[6]) },
  );

  const body = text.replace(/^ {0,3}#{1,6}[ \t].*$|^(?![ \t]*[-*>|]).+\n(?:=+|-{3,})[ \t]*$|<h([1-6])[^<>]{0,300}>[\s\S]{0,900}?<\/h\1>/gim, "\n");
  const paragraphs = body.split(/\n\s*\n/).map((paragraph) => ({ raw: paragraph.trim(), text: plain(paragraph) }));
  const first = paragraphs.slice(0, 40).find(({ raw, text: words }) => words.split(/\s+/).length >= 4 && words.length >= 20 && !/^(?:[-*+] |\||\d+\. )/.test(raw) && !/^(?:english|中文|简体|translations?\b)/i.test(words));
  return { headings, code, images, links, prose: plain(body), firstSentence: first?.text ?? "" };
}

function plain(markdown: string): string {
  return markdown
    .replace(/!\[[^\][]{0,400}\](?:\([^)]{0,900}\)|\[[^\]]{0,200}\])/g, " ")
    .replace(/<[^<>]{1,900}>/g, " ")
    .replace(/\[([^\][]{0,400})\](?:\([^)]{0,900}\)|\[[^\]]{0,200}\])/g, "$1")
    .replace(/^\s{0,3}\[[^\]]{1,200}\]:.*$/gm, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[*_`~]+/g, "")
    .replace(/&\w+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Resolves ./docs/../a.md against the folder of the README. Returns null for addresses that the list of files cannot answer. */
export function localPath(address: string, readme: string, repo: { owner: string; name: string; branch: string }): string | null {
  let target = address.trim();
  const own = new RegExp(`^https?://(?:github\\.com/${repo.owner}/${repo.name}/(?:blob|tree|raw)|raw\\.githubusercontent\\.com/${repo.owner}/${repo.name})/(?:refs/heads/)?(.+)$`, "i").exec(target);
  if (own) {
    // Files on another branch may well exist. I only know the main one.
    const branch = [`${repo.branch}/`, "HEAD/"].find((start) => own[1].startsWith(start));
    if (!branch) return null;
    target = `/${own[1].slice(branch.length)}`;
  }
  else if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#|\{|\$|%)/i.test(target)) return null;
  target = target.split(/[?#]/)[0];
  if (!target) return null;
  try {
    target = decodeURIComponent(target);
  } catch {
    // Not encoded properly. Compare it as it is.
  }
  const parts = target.startsWith("/") ? [] : readme.split("/").slice(0, -1);
  for (const part of target.split("/")) {
    if (part === "..") {
      // ../../issues is a well known trick to reach the pages of GitHub.
      if (!parts.length) return null;
      parts.pop();
    } else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/") || null;
}

interface Context {
  owner: string;
  name: string;
  branch: string;
  files: [path: string, bytes: number][];
  /** GitHub did not send the whole list, so a missing file proves nothing. */
  isCut: boolean;
  kind: Kind;
  size: Size;
}

const DEAD_BADGES: [RegExp, string][] = [
  [/travis-ci\.org/i, "travis-ci.org closed in 2021"],
  [/david-dm\.org/i, "david-dm.org is gone"],
  [/godoc\.org/i, "godoc.org moved to pkg.go.dev"],
];

export function readReadme(path: string | null, text: string, context: Context): ReadmeReport {
  if (!path || !text.trim()) {
    return { path, score: 0, words: 0, broken: [], parts: [{ id: "none", title: "There is a README", points: 0, of: 100, found: path ? "The file is empty." : "There is no README. Visitors see a list of files and have to guess." }] };
  }
  const { headings, code, images, links, prose, firstSentence } = outline(path, text);
  const words = prose ? prose.split(/\s+/).length : 0;
  const parts: ReadmePart[] = [];
  const add = (id: string, title: string, of: number, share: number, found: string) => parts.push({ id, title, of, points: Math.round(of * Math.min(1, Math.max(0, share))), found });
  const heading = (pattern: RegExp) => headings.find(({ text: title }) => pattern.test(title));
  const isReading = context.kind === "list" || context.kind === "documents" || context.kind === "course";
  const all = `${prose}\n${code.map((block) => block.text).join("\n")}`;

  const sentence = firstSentence.length > 130 ? `${firstSentence.slice(0, 127).trimEnd()}…` : firstSentence;
  add("what", "Says what it is", 15, firstSentence.split(/\s+/).length >= 6 ? 1 : firstSentence ? 0.6 : 0, firstSentence ? `“${sentence}”` : "I found no sentence near the top that says what this is.");

  const pictures = images.filter((address) => address && !BADGE.test(address));
  const example = code.find((block) => block.text.split("\n").filter((line) => line.trim() && !INSTALL_ONLY.test(line)).length >= 2);
  if (!isReading) {
    const showsCode = example && context.kind !== "app";
    add("look", "Shows it", 10, pictures.length ? 1 : showsCode ? 0.8 : 0, pictures.length ? count(pictures.length, "picture") + "." : showsCode ? "No picture, but there is an example in code." : "No picture and no example of the result.");
    const command = code.some((block) => COMMAND.test(block.text)) || COMMAND.test([...text.matchAll(/`([^`\n]+)`/g)].map(([, inline]) => inline).join("\n"));
    const place = heading(/install|set.?up|getting.?started|quick.?start|get.?started|run|build|develop|local|deploy/i);
    add("start", "How to install or start it", 20, command ? 1 : place ? 0.5 : 0, command ? "There is a command to copy." : place ? `The part “${place.text}” has no command to copy.` : "I found no steps to install or start it.");
    const usage = heading(/usage|how.?to|use|example|feature|api|guide|tutorial|demo|command|quick.?start|getting.?started/i);
    add("use", "How to use it", 15, example ? 1 : usage ? 0.6 : 0, example ? "There is an example with real code." : usage ? `The part “${usage.text}” explains it without an example.` : "I found no example of how to use it.");
  }

  const local = [...new Set([...links, ...images].flatMap((address) => localPath(address, path, context) ?? []))];
  let broken: string[] = [];
  if (local.length && context.files.length && !context.isCut) {
    const known = new Set<string>();
    for (const [file] of context.files) {
      known.add(file.toLowerCase());
      for (let end = file.lastIndexOf("/"); end > 0; end = file.lastIndexOf("/", end - 1)) known.add(file.slice(0, end).toLowerCase());
    }
    broken = local.filter((target) => !known.has(target.replace(/\/$/, "").toLowerCase()));
    add("links", "Links inside the repository work", 10, 1 - broken.length * 0.4, broken.length ? `${count(broken.length, "link")} ${broken.length === 1 ? "points" : "point"} to a file that does not exist: ${list(broken.slice(0, 3))}.` :local.length === 1 ? "There is one, and it works." : `All ${local.length} work.`);
  }

  const contents = heading(/table of contents|contents|index/i) || links.filter((address) => address.startsWith("#")).length >= 4;
  const isLong = words > 3500 && !contents && context.kind !== "list";
  add("length", "Long enough, not too long", 10, words < 25 ? 0 : words < 90 ? 0.4 : isLong ? 0.6 : 1, `${text.length >= 300_000 ? "More than " : ""}${number(words)} words${isLong ? " and no table of contents" : words < 90 ? ". That is short" : ""}.`);

  const skips = headings.some(({ level }, index) => index > 0 && level > headings[index - 1].level + 1);
  add("order", "Headings to find your way", 5, headings.length >= 3 ? (skips ? 0.7 : 1) : headings.length ? 0.5 : 0, headings.length ? `${count(headings.length, "heading")}${skips ? ", but some levels are skipped" : ""}.` : "No headings.");

  if (code.length) {
    const named = code.filter(({ language }) => language).length;
    add("code", "Code blocks name their language", 5, named / code.length, named === code.length ? "All of them, so the code gets colours." : `${named} of ${code.length}. The others are shown without colours.`);
  }

  const licence = heading(/licen[cs]e/i) || /\blicen[cs]ed?\b/i.test(all) || images.some((address) => /licen[cs]e/i.test(address));
  add("licence", "Names the licence", 5, licence ? 1 : 0, licence ? "Yes." : "It does not say which licence applies.");
  if (context.size !== "personal") {
    const help = heading(/contribut|help|develop/i) || /\bcontribut|pull requests?\b/i.test(prose);
    add("help", "Tells people how to help", 5, help ? 1 : 0, help ? "Yes." : "Nothing about contributing.");
  }

  const badges = images.filter((address) => BADGE.test(address));
  const dead = DEAD_BADGES.filter(([pattern]) => badges.some((address) => pattern.test(address))).map(([, reason]) => reason);
  const workflows = badges.flatMap((address) => new RegExp(`${context.owner}/${context.name}/actions/workflows/([^/]+)/badge`, "i").exec(address)?.[1] ?? []);
  const lost = context.isCut ? [] : workflows.filter((file) => !context.files.some(([known]) => known === `.github/workflows/${decodeURIComponent(file)}`));
  if (badges.length) {
    const problems = [...dead, ...lost.map((file) => `there is no workflow ${file}`)];
    add("badges", "Badges show something real", 5, 1 - problems.length * 0.6, problems.length ? `One or more badges are out of date: ${list(problems)}.` : `${count(badges.length, "badge")}, none of them is known to be dead.`);
  }

  const possible = parts.reduce((sum, part) => sum + part.of, 0);
  const earned = parts.reduce((sum, part) => sum + part.points, 0);
  return { path, words, broken, parts, score: Math.round((earned / possible) * 100) };
}
