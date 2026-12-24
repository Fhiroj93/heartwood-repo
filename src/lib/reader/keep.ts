import type { Facts } from "../facts";
import type { Address } from "../github/address";

/** Remembers what was read until the tab is closed, so that nothing is asked twice. The GitHub token is never part of it. */

const START = "heartwood:";
const memory = new Map<string, Facts>();
const keyOf = ({ owner, name }: Address) => `${owner}/${name}`.toLowerCase();

export function remembered(address: Address): Facts | null {
  const key = keyOf(address);
  const known = memory.get(key);
  if (known) return known;
  try {
    const text = sessionStorage.getItem(START + key);
    return text ? (JSON.parse(text) as Facts) : null;
  } catch {
    return null;
  }
}

export function remember(address: Address, facts: Facts) {
  const key = keyOf(address);
  memory.set(key, facts);
  try {
    sessionStorage.setItem(START + key, JSON.stringify(facts));
  } catch {
    // The room for one site is limited. The older ones go, and if that is not enough the memory still has it.
    try {
      for (const old of Object.keys(sessionStorage).filter((name) => name.startsWith(START))) sessionStorage.removeItem(old);
      sessionStorage.setItem(START + key, JSON.stringify(facts));
    } catch {
      // Private windows sometimes allow no storage at all.
    }
  }
}
