import type { Address } from "@/lib/github/address";

/** Three real repositories, saved on this site. They open without asking GitHub, so the first visit always works. */
export interface Example extends Address {
  line: string;
}

export const EXAMPLES: Example[] = [
  { owner: "expressjs", name: "express", line: "17 years old and still growing" },
  { owner: "pallets", name: "flask", line: "most of it made by two people" },
  { owner: "request", name: "request", line: "it stopped growing in 2020" },
];

export const findExample = ({ owner, name }: Address) => EXAMPLES.find((item) => item.owner.toLowerCase() === owner.toLowerCase() && item.name.toLowerCase() === name.toLowerCase());
