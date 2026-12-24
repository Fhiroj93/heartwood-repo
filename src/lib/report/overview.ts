import type { Facts } from "../facts";
import type { Rings } from "../rings/build";
import { count, daysBetween, duration, list, number, quote, showDate, showMonth } from "../words";
import type { Kind, Profile } from "./profile";
import type { Pulse } from "./pulse";

/** Describes the project in a few plain sentences. Every sentence comes from a number or a file. */

const NAMES: Record<Kind, (language: string) => string> = {
  library: (language) => `a ${language}library that other programs build on`,
  tool: (language) => `a command line tool${language && ` written in ${language.trim()}`}`,
  app: (language) => `an application${language && ` written in ${language.trim()}`}`,
  project: (language) => `a ${language}project`,
  template: (language) => `a ${language}template to start new projects from`,
  course: () => "learning material",
  list: () => "a list of links that people collected by hand",
  documents: () => "a collection of documents, not a program",
  empty: () => "still empty",
};

const WEEK = 7 * 86400_000;

/** GitHub counts in weeks, so the month is only certain when the whole week lies in it. */
function firstCommit({ history, commits }: Facts): string {
  const start = (history.firstWeek * 1000) + (history.weeks[0]?.[0] ?? 0) * WEEK;
  const oldest = commits.at(-1)?.at;
  if (oldest && Date.parse(oldest) < start + WEEK) return showMonth(oldest);
  const [first, last] = [start, start + WEEK - 1].map((at) => new Date(at).toISOString());
  return showMonth(first) === showMonth(last) ? showMonth(first) : `the week of ${showDate(first)}`;
}

const an = (text: string) => text.replace(/^a (?=[AEIO])/, "an ");

export function overview(facts: Facts, rings: Rings, profile: Profile, pulse: Pulse): string[] {
  const { repo, history, published } = facts;
  const { kind, language, packageName } = profile;
  const what = `${repo.name} is ${an(NAMES[kind](language ? `${language} ` : ""))}.${packageName ? ` It is published on ${published?.registry} as ${packageName}.` : ""}`;
  if (kind === "empty") return [`${repo.name} is still empty. There is nothing to read yet. Push a first file and come back.`];

  const sentences = [what];
  if (repo.description) sentences.push(`Its own words: ${quote(repo.description)}`);

  if (published?.retired) sentences.push(`Its authors have given up the ${published.registry} package. They write: ${quote(published.retired)}`);

  const days = pulse.daysSinceWork;
  if (days !== null && rings.list.length) {
    const began = history.source === "all" ? `The first commit is from ${firstCommit(facts)}` : `It has been on GitHub since ${showMonth(repo.createdAt)}`;
    const now = repo.isArchived
      ? "it is archived now, so nobody can change it any more"
      : days <= 120 && pulse.recentCommits > 0
        ? `the work goes on: ${count(pulse.recentCommits, "commit")} in the last three months`
        : days <= 365
          ? `the last change was ${days < 1 ? "today" : `${duration(days)} ago`}`
          : `nobody has changed the code for ${duration(days)}`;
    sentences.push(`${began}, and ${now}.`);
  }
  const { names, isLastYear } = pulse.carriers;
  const people = rings.people;
  if (people.length > 1 && history.source === "all") {
    const all = people.reduce((sum, person) => sum + person.total, 0);
    const top = people.slice(0, 2);
    const part = top.reduce((sum, person) => sum + person.total, 0) / all;
    sentences.push(part > 0.6 ? `Most of it was written by ${list(top.map(({ name, total }) => `${name} (${count(total, "commit")})`))}.` : `${people.length >= 90 ? "At least " : ""}${number(people.length)} people have worked on it.`);
  } else if (people.length === 1) sentences.push(`${people[0].name} made it alone.`);
  if (names.length === 1 && isLastYear && people.length > 3 && !repo.isArchived && days !== null && days <= 365) sentences.push(`At the moment ${names[0]} does most of the work.`);
  if (repo.stars >= 50) sentences.push(`${number(repo.stars)} people have starred it.`);
  if (repo.forkOf) sentences.push(`It is a copy (a fork) of ${repo.forkOf}.`);
  return sentences;
}

export const ageInWords = (facts: Facts, rings: Rings) => (rings.list.length ? duration(daysBetween(new Date(rings.list[0].start * 1000).toISOString(), facts.takenAt)) : "");
