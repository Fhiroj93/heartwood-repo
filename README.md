# Heartwood

Read a GitHub repository like a tree. Paste an address, its history grows into a slice of wood, and you get a report that says what is healthy, what is not, and what to fix first.

| Light | Dark |
| --- | --- |
| ![Heartwood by day: a large slice of a tree with year labels, a hand lens and a sign that explains one ring](docs/light.png) | ![The same slice at night, lit by one lamp from the side](docs/dark.png) |

**Try it:** https://heartwood-repo.vercel.app (free, no account, no key needed)

## What it does

- Draws the whole life of a repository as a slice of a tree. A ring stands for a week, a month, a quarter or a year, depending on the age of the project. You can turn the slice and read each ring through a hand lens, with the mouse, a finger or the arrow keys.
- Gives a score to four layers and shows every question behind it, with the points and the reason.
- Explains the code to a newcomer: what it is built with, what each folder is for, and where to start reading.
- Compares npm and PyPI packages with their newest versions and looks for known security problems in the OSV database.
- Points at possible security issues, such as keys and private files in the open or risky workflow settings, and says how to check each one.
- Lists the changes that help the most for the least work. Many come with a finished file (README, licence, tests workflow, issue form) that you can copy, download or open in GitHub's editor.
- Gives you the report as Markdown, the slice as a picture of 2400 × 3000 pixels, and a badge for your README.
- With your own API key (Google Gemini, OpenAI, Anthropic or any compatible server), a model can explain the repository to you as a newcomer. Everything else works without a key.

Three repositories are saved on the site: [Express](https://heartwood-repo.vercel.app/r/expressjs/express), [Flask](https://heartwood-repo.vercel.app/r/pallets/flask) and [request](https://heartwood-repo.vercel.app/r/request/request). They open without asking GitHub.

## How to read a slice

| In the wood | In the repository |
| --- | --- |
| A wide ring | Many commits |
| Thin, dark rings | A quiet time |
| A knot | A release |
| A dark scar | A lot of code was taken out at once |
| A pale line from the middle outwards | One person, as long as they stay |
| A green edge | Somebody worked on it in the last months |
| Dry cracks, no green | Nobody has worked on it for a long time |

All of this is counted. Only the outline of the slice is made up, and it is always the same for the same repository.

## How the scores work

| Layer | Counts | What it asks |
| --- | ---: | --- |
| Bark | 25% | README part by part, licence, description, topics, guide for helpers |
| Living layer | 20% | Recent work, releases, answers to issues, how many people carry the work, commit messages |
| Sapwood | 25% | Tests, automatic checks, code style, types, lock file, files that do not belong there |
| Heartwood | 30% | Known security problems, old and retired packages, private files, workflow settings, security policy |

Every question gives points, and the score of a layer is the share of points it got. Questions that do not fit are left out: a first project is not asked for a security policy, and a list of links is not asked for tests. The scores are estimates made by fixed rules. The same facts always give the same score.

## How it works

Your browser reads the repository, does all the sums and draws the slice. There is no database. The server only delivers the pages and puts the name from the address into the title of a shared report.

1. `src/lib/github` asks the GitHub API about seven questions for each report and reads the files from a place that does not count against the limit.
2. `src/lib/packages` reads the package and lock files and asks npm, PyPI and OSV about them.
3. `src/lib/rings` turns the commits into rings.
4. `src/lib/slice` lets the wood grow, each ring on top of the one before, and draws it with one shader. The same table that shapes the wood knows which ring is under your pointer.
5. `src/lib/report` gives the points and writes the next steps.

GitHub answers 60 requests an hour without a token. That is enough for about 8 reports. The page shows what is left and when it starts again. You can add a free GitHub token without any permission for 5,000 an hour. It is kept in the open page only and is never saved.

## Privacy

No account, no cookies, no analytics. The [privacy page](https://heartwood-repo.vercel.app/privacy) lists every address your browser asks and what each of them gets to know. An AI key goes straight from your browser to the provider you chose.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/Fhiroj93/heartwood-repo.git
cd heartwood-repo
corepack enable        # makes pnpm available
pnpm install
pnpm dev               # open http://localhost:3000
```

There are no environment variables to set. Before you send a change, run `pnpm check` (lint, types, unit tests, build). The browser tests run with `pnpm build` and then `pnpm e2e`. They play GitHub themselves, so they use up none of your requests.

## Put up your own copy

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/Fhiroj93/heartwood-repo)

The name, the links and the address are in `src/config/site.ts`.

## Where things are

```
src/app             pages, styles, fonts, social image
src/components      reader (first screen), slice, report, guide (AI), landing, site
src/data            folder names, tools, file templates, the saved examples
src/lib/github      asks GitHub, counts the requests
src/lib/packages    manifests, lock files, registries, security problems
src/lib/rings       commits to rings, rings to sentences
src/lib/slice       growth, shader, lens, everything that moves
src/lib/report      the questions, the points and the next steps
src/lib/guide       what the AI gets to read and how its answer is checked
src/lib/ai          talks to the AI providers, with your key
public/examples     three repositories, saved as facts
tests, e2e          unit tests and four browser tests
```

## Good first contributions

- A repository that Heartwood judges wrongly. Open an issue with the address and what is wrong. This helps most.
- More folder and file names with their meaning in `src/data/places.ts`.
- More tools it can recognise in `src/data/tech.ts`.
- Anything from the [roadmap](ROADMAP.md).

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to send a change.

## Licence and author

[MIT](LICENSE). The fonts National Park and Fragment Mono are free under the SIL Open Font License, see `src/app/fonts`. Heartwood is not made by GitHub and has no connection with GitHub.

Made by [Fhiroj Shaik](https://github.com/Fhiroj93): [free AI courses](https://learn-with-fhiroj-courses.netlify.app/), [YouTube](https://www.youtube.com/@lwf_123f), [Instagram](https://www.instagram.com/learn.with.fhiroj/), [email](mailto:fhirojshaik231@gmail.com).
