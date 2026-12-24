import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EXAMPLES } from "@/data/examples";
import type { Facts } from "../facts";
import { buildRings } from "../rings/build";
import { grow, type Wood } from "./grow";

/** The wood of the first example for pictures that are made during the build. */
export function exampleWood(): Wood {
  const [{ owner, name }] = EXAMPLES;
  const facts = JSON.parse(readFileSync(join(process.cwd(), "public/examples", `${name}.json`), "utf8")) as Facts;
  return grow(`${owner}/${name}`, buildRings(facts));
}
