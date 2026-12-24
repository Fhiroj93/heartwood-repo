import type { Facts } from "../facts";
import { buildRings, type Rings } from "../rings/build";
import { duration } from "../words";
import { barkChecks, heartwoodChecks, livingChecks, sapwoodChecks, type Check } from "./checks";
import { overview } from "./overview";
import { readPackages, type PackageRow } from "./packages";
import { readProfile, type Profile, type Size } from "./profile";
import { readPulse, type Pulse } from "./pulse";
import { readReadme, type ReadmeReport } from "./readme";
import { findRisks, type Finding } from "./security";
import { findLanguages, findStack, type Language, type StackItem } from "./stack";
import { nextSteps, type Step } from "./steps";
import { readStructure, type Structure } from "./structure";

/** Turns facts into the report. Pure code: the same facts always give the same report. */

export type LayerId = "bark" | "living" | "sapwood" | "heartwood";

export interface Layer {
  id: LayerId;
  name: string;
  about: string;
  /** Its share of the total. The four shares add up to 100. */
  weight: number;
  /** Null when no question of this layer fits the project. */
  score: number | null;
  verdict: string;
  checks: Check[];
}

export interface Report {
  facts: Facts;
  rings: Rings;
  profile: Profile;
  pulse: Pulse;
  overview: string[];
  score: number | null;
  layers: Layer[];
  readme: ReadmeReport;
  languages: Language[];
  stack: StackItem[];
  structure: Structure;
  packages: PackageRow[];
  risks: Finding[];
  steps: Step[];
}

const ABOUT: Record<LayerId, { name: string; about: string; weight: number }> = {
  bark: { name: "Bark", about: "What a visitor sees first: README, description and licence.", weight: 25 },
  living: { name: "Living layer", about: "What happens now: commits, releases, answers and people.", weight: 20 },
  sapwood: { name: "Sapwood", about: "The code and how it is kept in order.", weight: 25 },
  heartwood: { name: "Heartwood", about: "What it stands on: packages and security.", weight: 30 },
};

const VERDICTS: Record<LayerId, [good: string, fair: string, weak: string]> = {
  bark: ["A visitor understands this project in a minute.", "A fair first impression with some gaps.", "A visitor has to guess a lot here."],
  living: ["Alive and well looked after.", "It lives, but not everything gets attention.", "There is little life here at the moment."],
  sapwood: ["Solid, well kept wood.", "Good wood with a few soft spots.", "The code works without a net."],
  heartwood: ["The core is sound.", "The core holds, but it needs some care.", "The core needs care soon."],
};

export const JUDGED_AS: Record<Size, string> = {
  personal: "a personal project. Questions that only matter for larger projects are left out.",
  team: "a small team project.",
  public: "a public project that many people rely on, so all questions count.",
};

function makeLayer(id: LayerId, found: (Check | null)[]): Layer {
  const checks = found.filter((check): check is Check => check !== null);
  const of = checks.reduce((sum, check) => sum + check.of, 0);
  const score = of ? Math.round((checks.reduce((sum, check) => sum + check.points, 0) / of) * 100) : null;
  const [good, fair, weak] = VERDICTS[id];
  return { id, ...ABOUT[id], checks, score, verdict: score === null ? "Not judged." : score >= 80 ? good : score >= 55 ? fair : weak };
}

/** The four layers, each counted by its weight. Layers without a score are left out. */
export function totalScore(layers: Layer[]): number | null {
  const judged = layers.filter((layer): layer is Layer & { score: number } => layer.score !== null);
  const weight = judged.reduce((sum, layer) => sum + layer.weight, 0);
  return weight ? Math.round(judged.reduce((sum, layer) => sum + layer.score * layer.weight, 0) / weight) : null;
}

export function analyse(facts: Facts): Report {
  const rings = buildRings(facts);
  const profile = readProfile(facts);
  const pulse = readPulse(facts);
  const { repo, tree } = facts;
  const readmePath = Object.keys(facts.files).find((path) => /(?:^|\/)readme(?:\.\w+)?$/i.test(path)) ?? null;
  const readme = readReadme(readmePath, readmePath ? facts.files[readmePath] : "", { owner: repo.owner, name: repo.name, branch: repo.branch, files: tree.files, isCut: tree.isCut, kind: profile.kind, size: profile.size });
  const packages = readPackages(facts, profile.kind);
  const risks = findRisks(facts, profile.scripts);
  const stack = findStack(facts);
  const isEmpty = profile.kind === "empty";
  const layers = [
    makeLayer("bark", isEmpty ? [] : barkChecks(facts, profile, readme)),
    makeLayer("living", isEmpty ? [] : livingChecks(facts, profile, pulse)),
    makeLayer("sapwood", isEmpty ? [] : sapwoodChecks(facts, profile)),
    makeLayer("heartwood", isEmpty ? [] : heartwoodChecks(facts, profile, packages, risks)),
  ];
  if (pulse.daysSinceWork !== null && pulse.daysSinceWork > 730) layers[1].verdict = `Nobody has worked on it for ${duration(pulse.daysSinceWork)}.`;
  if (repo.isArchived) layers[1].verdict = "This project is archived. It is finished, so this layer is not judged.";
  return {
    facts,
    rings,
    profile,
    pulse,
    overview: overview(facts, rings, profile, pulse),
    score: totalScore(layers),
    layers,
    readme,
    languages: findLanguages(facts.languages),
    stack,
    structure: readStructure(facts, profile),
    packages,
    risks,
    steps: nextSteps({ facts, profile, layers, readme, packages, risks, stack }),
  };
}
