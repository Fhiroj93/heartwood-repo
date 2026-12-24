import { z } from "zod";
import type { JsonSchema } from "./types";

// Zod can generate code at run time to go faster. Our security policy blocks that, so tell it not to try.
z.config({ jitless: true });

/** Finds the JSON value in a model reply, even when it is wrapped in a code fence or a sentence. */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const candidates = [trimmed];
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) candidates.push(fence[1].trim());
  const start = trimmed.search(/[[{]/);
  const end = Math.max(trimmed.lastIndexOf("}"), trimmed.lastIndexOf("]"));
  if (start !== -1 && end > start) candidates.push(trimmed.slice(start, end + 1));

  for (const candidate of candidates) {
    for (const attempt of [candidate, candidate.replace(/,\s*([}\]])/g, "$1")]) {
      try {
        return JSON.parse(attempt);
      } catch {
        // Try the next form.
      }
    }
  }
  throw new Error("No JSON found in the reply.");
}

const KEPT = new Set(["type", "description", "enum", "required", "title"]);

function limitsAsText(schema: Record<string, unknown>): string {
  const notes: string[] = [];
  const range = (low: unknown, high: unknown, unit: string) => {
    // zod adds the safe-integer range to every integer. It carries no information for the model.
    const min = typeof low === "number" && low > Number.MIN_SAFE_INTEGER ? low : undefined;
    const max = typeof high === "number" && high < Number.MAX_SAFE_INTEGER ? high : undefined;
    if (min !== undefined && max !== undefined) notes.push(min === max ? `exactly ${min}${unit}` : `${min} to ${max}${unit}`);
    else if (min !== undefined) notes.push(`at least ${min}${unit}`);
    else if (max !== undefined) notes.push(`at most ${max}${unit}`);
  };
  range(schema.minimum, schema.maximum, "");
  range(schema.minLength, schema.maxLength, " characters");
  range(schema.minItems, schema.maxItems, " items");
  return notes.join(", ");
}

/**
 * Providers accept different subsets of JSON Schema. This keeps the part that all of them accept
 * and moves limits such as "at most 5 items" into the description, where the model can still read them.
 */
export function toProviderSchema(input: JsonSchema): JsonSchema {
  const visit = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(visit);
    if (typeof node !== "object" || node === null) return node;
    const schema = node as Record<string, unknown>;
    const output: Record<string, unknown> = {};

    for (const key of Object.keys(schema)) if (KEPT.has(key)) output[key] = schema[key];
    if ("const" in schema) output.enum = [schema.const];
    const variants = schema.anyOf ?? schema.oneOf;
    if (variants) output.anyOf = visit(variants);
    if (schema.items) output.items = visit(schema.items);
    if (schema.properties) {
      const properties = schema.properties as Record<string, unknown>;
      output.properties = Object.fromEntries(Object.entries(properties).map(([name, value]) => [name, visit(value)]));
      output.required = Object.keys(properties);
      output.additionalProperties = false;
    }
    const limits = limitsAsText(schema);
    if (limits) output.description = [output.description, `(${limits})`].filter(Boolean).join(" ");
    return output;
  };
  return visit(input) as JsonSchema;
}

/**
 * Every field must be present in the reply, so use `.nullable()` instead of `.optional()` in schemas
 * you pass here.
 */
export function schemaFor(schema: z.ZodType): JsonSchema {
  return toProviderSchema(z.toJSONSchema(schema, { io: "output", unrepresentable: "any" }) as JsonSchema);
}
