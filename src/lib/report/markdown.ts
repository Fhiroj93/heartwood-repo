import { site } from "../../config/site";
import { keyMoments, ringText, ringTitle } from "../rings/story";
import { count, scoreWord, showDate, workTime } from "../words";
import { JUDGED_AS, type Report } from "./index";

/** The report as one Markdown file, and the line for a badge. */

/** Text from a repository is not ours. Without its special signs it cannot add links, pictures or HTML to the file. */
const escape = (text: string) => text.replace(/\s+/g, " ").replace(/[\\`*_[\]<>|~]/g, "\\$&");
export const safe = (text: string) => escape(text).trim();

const fence = (content: string) => {
  const longest = Math.max(2, ...[...content.matchAll(/`+/g)].map(([ticks]) => ticks.length));
  return `${"`".repeat(longest + 1)}\n${content.trimEnd()}\n${"`".repeat(longest + 1)}`;
};

export const reportLink = ({ owner, name }: { owner: string; name: string }) => `${site.url}/r/${owner}/${name}`;

export function badgeLine({ facts, score }: Report): string {
  const label = score === null ? "read the rings" : `${score} of 100`;
  return `[![Heartwood: ${label}, ${showDate(facts.takenAt)}](https://img.shields.io/badge/Heartwood-${encodeURIComponent(label)}-14342A)](${reportLink(facts.repo)})`;
}

export function toMarkdown(report: Report): string {
  const { facts, rings, layers, score, steps, stack, languages, structure, packages, risks, profile } = report;
  const { repo } = facts;
  const lines: string[] = [];
  const add = (...text: string[]) => lines.push(...text, "");

  add(`# ${safe(repo.owner)}/${safe(repo.name)}`, "", `Read with [Heartwood](${reportLink(repo)}) on ${showDate(facts.takenAt)}. The scores are estimates made by fixed rules. They help you decide what to look at first.`);
  add(...report.overview.map(safe));

  if (score !== null) {
    add("## Scores", "", `**${score} of 100, ${scoreWord(score).toLowerCase()}.** Judged as ${JUDGED_AS[profile.size]}`, "", "| Layer | Score | Share of the total |", "| --- | ---: | ---: |", ...layers.map((layer) => `| ${layer.name} | ${layer.score ?? "not judged"} | ${layer.score === null ? "left out" : `${layer.weight}%`} |`));
    for (const layer of layers) {
      if (!layer.checks.length) continue;
      add(`### ${layer.name}: ${layer.score} of 100`, "", `${layer.about} ${layer.verdict}`, "", ...layer.checks.map(({ title, points, of, found }) => `- **${title}**, ${points} of ${of} points. ${safe(found)}`));
      if (layer.id === "bark" && report.readme.path) add("The parts of the README:", "", ...report.readme.parts.map(({ title, points, of, found }) => `- ${title}, ${points} of ${of}. ${safe(found)}`));
    }
  }
  if (steps.length) {
    add("## What to do next", "", "The changes that help the most for the least work come first.");
    steps.forEach((step, index) => {
      // The hints contain code on purpose. Only the backticks we wrote ourselves are kept.
      add(`### ${index + 1}. ${safe(step.title)}`, "", `${safe(step.why)} About ${workTime(step.minutes)}.`, "", ...step.todo.map((item) => `- ${item.split("`").map((part, at) => (at % 2 ? `\`${part}\`` : escape(part))).join("")}`));
      if (step.file) add(`${step.file.isNew ? "New file" : "To add to"} \`${step.file.path}\`:`, "", fence(step.file.content));
    });
  }
  const moments = keyMoments(rings).map(({ ring }) => ring).sort((a, b) => a - b);
  if (moments.length) add("## What the rings tell", "", ...moments.map((ring) => `- **${ringTitle(rings.list[ring], rings.unit)}**: ${safe(ringText(rings.list[ring]))}`));
  if (languages.length || stack.length) add("## Built with", "", ...languages.map(({ name, share }) => `- ${safe(name)}: ${share < 0.01 ? "under 1" : Math.round(share * 100)}%`), ...stack.map(({ name, evidence }) => `- ${name} (found: ${safe(evidence)})`));
  if (structure.branches.length) add("## Folders", "", ...structure.branches.map(({ name, files, meaning }) => `- \`${name.replace(/`/g, "'")}\`, ${count(files, "file")}. ${safe(meaning ?? "")}`));
  if (packages.length) {
    add("## Packages", "", "| Package | Uses | Newest | Known problems |", "| --- | --- | --- | --- |", ...packages.map(({ item, version, facts: info, advisories }) => `| ${safe(item.name)} | ${safe(version ?? item.wanted) || "any"} | ${safe(info?.latest ?? "not checked")} | ${advisories.length ? advisories.map(({ id, severity }) => `${severity}: ${id}`).join(", ") : "none known"} |`));
  }
  if (risks.length) add("## Possible security issues", "", "Each of these is a reason to look. None of them is a proof.", "", ...risks.map(({ title, where, detail, check }) => `- **${safe(title)}** in ${safe(where)}. ${safe(detail)} ${safe(check)}`));
  if (facts.gaps.length) add("## What I could not read", "", ...facts.gaps.map((gap) => `- ${safe(gap)}`));
  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}
