import type { z } from "zod";
import { extractJson, schemaFor } from "./json";
import { PROVIDERS } from "./providers";
import { AiError, toAiError, type AiConfig, type AiRequest, type AiResult, type ModelOption } from "./types";

const MAX_ATTEMPTS = 3;
const LONGEST_WAIT_MS = 20_000;

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new AiError("cancelled"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    if (signal?.aborted) stop();
    else signal?.addEventListener("abort", stop, { once: true });
  });
}

/** Sends a request and returns the full reply. Retries only when nothing has been shown to the visitor yet. */
export async function generateText(config: AiConfig, request: AiRequest): Promise<AiResult> {
  for (let attempt = 1; ; attempt++) {
    let started = false;
    try {
      const result = await PROVIDERS[config.provider].send(config, {
        ...request,
        onText: (text) => {
          started = true;
          request.onText?.(text);
        },
      });
      if (!result.text.trim()) throw new AiError("bad-output", { message: "The model sent back an empty reply. Try again." });
      return result;
    } catch (caught) {
      const error = toAiError(caught);
      const pause = error.retryAfterMs ?? attempt * 1500;
      const canRetry =
        !started && attempt < MAX_ATTEMPTS && pause <= LONGEST_WAIT_MS && (error.kind === "busy" || error.retryAfterMs !== undefined);
      if (!canRetry) throw error;
      request.onRetry?.();
      await wait(pause, request.signal);
    }
  }
}

export interface JsonRequest<T> extends Omit<AiRequest, "jsonSchema"> {
  schema: z.ZodType<T>;
}

/** Asks for structured data and checks it. If the reply does not match, the model gets one chance to fix it. */
export async function generateJson<T>(config: AiConfig, { schema, ...request }: JsonRequest<T>): Promise<AiResult & { data: T }> {
  const jsonSchema = schemaFor(schema);
  let messages = request.messages;
  let problem = "";

  for (let attempt = 1; attempt <= 2; attempt++) {
    const result = await generateText(config, { ...request, messages, jsonSchema });
    try {
      const parsed = schema.safeParse(extractJson(result.text));
      if (parsed.success) return { ...result, data: parsed.data };
      problem = parsed.error.issues
        .slice(0, 6)
        .map((issue) => `${issue.path.join(".") || "reply"}: ${issue.message}`)
        .join("; ");
    } catch (error) {
      problem = error instanceof Error ? error.message : "Unreadable reply";
    }
    messages = [
      ...request.messages,
      { role: "assistant", content: result.text },
      { role: "user", content: `That reply had problems: ${problem}. Send the corrected JSON only.` },
    ];
  }
  throw new AiError("bad-output", { detail: problem });
}

/** Checks that a key works and returns the models it can use, with a sensible default first. */
export async function connect(config: AiConfig, signal?: AbortSignal): Promise<{ models: ModelOption[]; suggested: string }> {
  const provider = PROVIDERS[config.provider];
  if (config.provider !== "custom" && !config.apiKey.trim()) {
    throw new AiError("key", { message: "Paste your API key first." });
  }
  let models: ModelOption[] = [];
  try {
    models = await provider.listModels(config, signal);
  } catch (caught) {
    const error = toAiError(caught);
    // Many compatible servers have no model list. The visitor can still type a model name.
    if (config.provider !== "custom" || error.kind === "key" || error.kind === "cancelled" || !config.model) throw error;
  }
  const available = new Set(models.map((model) => model.id));
  const suggested = provider.preferredModels.find((id) => available.has(id)) ?? models[0]?.id ?? config.model;
  return { models, suggested };
}
