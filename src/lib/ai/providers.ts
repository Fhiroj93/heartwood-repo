import { readEvents } from "./sse";
import {
  AiError,
  type AiConfig,
  type AiRequest,
  type AiResult,
  type AiUsage,
  type ModelOption,
  type ProviderId,
} from "./types";

/**
 * Every request in this file goes straight from the visitor's browser to the provider they chose.
 * Nothing passes through our server, so there is no place where a key could be logged or stored.
 */

const DEFAULT_MAX_TOKENS = 16_000;
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta";
const OPENAI_URL = "https://api.openai.com/v1";

export interface Provider {
  id: ProviderId;
  label: string;
  /** Where a visitor can create a key. */
  keyUrl?: string;
  keyHint: string;
  /** Best defaults first. The first one the key can use is preselected. */
  preferredModels: string[];
  send(config: AiConfig, request: AiRequest): Promise<AiResult>;
  listModels(config: AiConfig, signal?: AbortSignal): Promise<ModelOption[]>;
}

function hideKey(text: string, key: string): string {
  return key.length > 5 ? text.split(key).join("[your key]") : text;
}

interface ProviderErrorBody {
  error?:
    | { message?: string; code?: string | number; status?: string; type?: string; details?: { reason?: string }[] }
    | string;
  message?: string;
}

export function errorFromStatus(status: number, body: ProviderErrorBody | null, key: string, retryAfter?: string | null) {
  const error = typeof body?.error === "object" ? body.error : undefined;
  const raw = error?.message ?? (typeof body?.error === "string" ? body.error : body?.message) ?? `HTTP ${status}`;
  const detail = hideKey(raw, key).slice(0, 600);
  const code = String(error?.code ?? error?.status ?? error?.type ?? "");
  const reasons = (error?.details ?? []).map((item) => item?.reason);
  const seconds = Number(retryAfter);
  const retryAfterMs = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined;

  if (reasons.includes("API_KEY_INVALID") || code === "invalid_api_key" || status === 401) {
    return new AiError("key", { detail });
  }
  if (code === "context_length_exceeded" || status === 413 || /too long|exceeds the maximum|context (length|window)/i.test(raw)) {
    return new AiError("too-long", {
      detail,
      message: "Your text is too long for this model. Shorten it or pick a model with a larger context window.",
    });
  }
  if (status === 404 || (status === 400 && /model.*(not found|not exist|not supported|no longer available)/i.test(raw))) {
    return new AiError("model", { detail });
  }
  if (status === 403) return new AiError("key", { detail });
  if (status === 402 || status === 429) return new AiError("quota", { detail, retryAfterMs });
  if (status === 408 || status >= 500) return new AiError("busy", { detail, retryAfterMs });
  return new AiError("unknown", { detail });
}

async function call(url: string, init: RequestInit, key: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, credentials: "omit", referrerPolicy: "no-referrer" });
  } catch (error) {
    if (init.signal?.aborted) throw new AiError("cancelled");
    throw new AiError("network", { detail: error instanceof Error ? hideKey(error.message, key) : undefined });
  }
  if (response.ok) return response;
  const body = (await response.json().catch(() => null)) as ProviderErrorBody | null;
  throw errorFromStatus(response.status, body, key, response.headers.get("retry-after"));
}

function parseEvent<T>(payload: string): T | null {
  if (payload === "[DONE]") return null;
  try {
    return JSON.parse(payload) as T;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ Gemini */

interface GeminiChunk {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  error?: { message?: string; code?: number };
}

const gemini: Provider = {
  id: "gemini",
  label: "Google Gemini",
  keyUrl: "https://aistudio.google.com/apikey",
  keyHint: "Free keys are available in Google AI Studio.",
  preferredModels: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash", "gemini-flash-latest"],

  async send(config, request) {
    const response = await call(
      `${GEMINI_URL}/models/${encodeURIComponent(config.model)}:streamGenerateContent?alt=sse`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": config.apiKey },
        signal: request.signal,
        body: JSON.stringify({
          ...(request.system ? { systemInstruction: { parts: [{ text: request.system }] } } : {}),
          contents: request.messages.map((message) => ({
            role: message.role === "assistant" ? "model" : "user",
            parts: [{ text: message.content }],
          })),
          generationConfig: {
            maxOutputTokens: request.maxTokens ?? DEFAULT_MAX_TOKENS,
            ...(request.jsonSchema
              ? { responseMimeType: "application/json", responseJsonSchema: request.jsonSchema }
              : {}),
          },
        }),
      },
      config.apiKey,
    );

    let text = "";
    let finish = "";
    const usage: AiUsage = {};
    for await (const payload of readEvents(response)) {
      const chunk = parseEvent<GeminiChunk>(payload);
      if (!chunk) continue;
      if (chunk.error) throw errorFromStatus(chunk.error.code ?? 500, { error: chunk.error }, config.apiKey);
      if (chunk.promptFeedback?.blockReason) throw new AiError("declined", { detail: chunk.promptFeedback.blockReason });
      const candidate = chunk.candidates?.[0];
      const added = (candidate?.content?.parts ?? [])
        .filter((part) => !part.thought)
        .map((part) => part.text ?? "")
        .join("");
      if (added) {
        text += added;
        request.onText?.(text);
      }
      if (candidate?.finishReason) finish = candidate.finishReason;
      if (chunk.usageMetadata) {
        usage.inputTokens = chunk.usageMetadata.promptTokenCount;
        usage.outputTokens =
          (chunk.usageMetadata.candidatesTokenCount ?? 0) + (chunk.usageMetadata.thoughtsTokenCount ?? 0);
      }
    }
    if (finish === "MAX_TOKENS") throw new AiError("too-long");
    if (!text && finish && finish !== "STOP") throw new AiError("declined", { detail: finish });
    return { text, model: config.model, usage };
  },

  async listModels(config, signal) {
    const response = await call(
      `${GEMINI_URL}/models?pageSize=1000`,
      { headers: { "x-goog-api-key": config.apiKey }, signal },
      config.apiKey,
    );
    const body = (await response.json()) as {
      models?: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[];
    };
    return (body.models ?? [])
      .filter((model) => model.supportedGenerationMethods?.includes("generateContent"))
      .map((model) => ({ id: model.name.replace(/^models\//, ""), label: model.displayName ?? model.name }))
      .filter(
        (model) =>
          model.id.startsWith("gemini-") &&
          // Models that make pictures, sound or something else cannot explain code.
          !/(image|nano banana|tts|audio|live|embedding|robotics|computer-use|customtools|transcri|translat|video)/i.test(`${model.id} ${model.label}`),
      );
  },
};

/* ------------------------------------------------------------------ OpenAI */

interface OpenAiEvent {
  type?: string;
  delta?: string;
  message?: string;
  code?: string;
  response?: {
    usage?: { input_tokens?: number; output_tokens?: number };
    incomplete_details?: { reason?: string };
    error?: { message?: string; code?: string };
  };
}

const openai: Provider = {
  id: "openai",
  label: "OpenAI",
  keyUrl: "https://platform.openai.com/api-keys",
  keyHint: "Needs an OpenAI API account with credit. A ChatGPT subscription is separate.",
  preferredModels: ["gpt-6.2-sol", "gpt-6.1-sol", "gpt-6.1-terra", "gpt-6-luna", "gpt-5.4-mini"],

  async send(config, request) {
    const response = await call(
      `${OPENAI_URL}/responses`,
      {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` },
        signal: request.signal,
        body: JSON.stringify({
          model: config.model,
          ...(request.system ? { instructions: request.system } : {}),
          input: request.messages,
          max_output_tokens: request.maxTokens ?? DEFAULT_MAX_TOKENS,
          stream: true,
          // Ask OpenAI not to keep this conversation in the account's stored responses.
          store: false,
          ...(request.jsonSchema
            ? { text: { format: { type: "json_schema", name: "result", schema: request.jsonSchema, strict: true } } }
            : {}),
        }),
      },
      config.apiKey,
    );

    let text = "";
    let refused = false;
    const usage: AiUsage = {};
    for await (const payload of readEvents(response)) {
      const event = parseEvent<OpenAiEvent>(payload);
      if (!event) continue;
      if (event.type === "response.output_text.delta" && event.delta) {
        text += event.delta;
        request.onText?.(text);
      } else if (event.type === "response.refusal.delta") {
        refused = true;
      } else if (event.type === "response.completed") {
        usage.inputTokens = event.response?.usage?.input_tokens;
        usage.outputTokens = event.response?.usage?.output_tokens;
      } else if (event.type === "response.incomplete") {
        const reason = event.response?.incomplete_details?.reason;
        throw new AiError(reason === "content_filter" ? "declined" : "too-long", { detail: reason });
      } else if (event.type === "response.failed" || event.type === "error") {
        const message = event.response?.error?.message ?? event.message ?? "The request failed.";
        const code = event.response?.error?.code ?? event.code;
        const kind = code === "rate_limit_exceeded" || code === "insufficient_quota" ? "quota" : "busy";
        throw new AiError(kind, { detail: hideKey(message, config.apiKey) });
      }
    }
    if (refused && !text) throw new AiError("declined");
    return { text, model: config.model, usage };
  },

  async listModels(config, signal) {
    const response = await call(
      `${OPENAI_URL}/models`,
      { headers: { authorization: `Bearer ${config.apiKey}` }, signal },
      config.apiKey,
    );
    const body = (await response.json()) as { data?: { id: string; created?: number }[] };
    return (body.data ?? [])
      .filter(
        (model) =>
          /^(gpt-|o\d)/.test(model.id) &&
          !/(audio|realtime|image|tts|transcribe|search|codex|instruct|embedding|moderation|research|cyber|healthcare|law|rosalind|computer-use|live)/i.test(
            model.id,
          ),
      )
      .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
      .map((model) => ({ id: model.id, label: model.id }));
  },
};

/* --------------------------------------------------------------- Anthropic */

async function anthropicClient(config: AiConfig) {
  // Loaded only when a visitor picks Claude, so it adds nothing to the first page load.
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  return new Anthropic({
    apiKey: config.apiKey,
    // The key belongs to the visitor and stays in their own browser, which is what this option is for.
    dangerouslyAllowBrowser: true,
    maxRetries: 0,
  });
}

function fromAnthropicError(error: unknown, config: AiConfig, signal?: AbortSignal): AiError {
  if (error instanceof AiError) return error;
  if (signal?.aborted) return new AiError("cancelled");
  const { status, error: body, headers, message } = (error ?? {}) as {
    status?: number;
    error?: ProviderErrorBody;
    headers?: Headers;
    message?: string;
  };
  if (typeof status === "number") return errorFromStatus(status, body ?? null, config.apiKey, headers?.get?.("retry-after"));
  return new AiError("network", { detail: message ? hideKey(message, config.apiKey) : undefined });
}

const anthropic: Provider = {
  id: "anthropic",
  label: "Anthropic Claude",
  keyUrl: "https://platform.claude.com/settings/keys",
  keyHint: "Needs a Claude Console account with credit. A Claude subscription is separate.",
  preferredModels: ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"],

  async send(config, request) {
    try {
      const client = await anthropicClient(config);
      const stream = client.messages.stream(
        {
          model: config.model,
          max_tokens: request.maxTokens ?? DEFAULT_MAX_TOKENS,
          ...(request.system ? { system: request.system } : {}),
          messages: request.messages,
          ...(request.jsonSchema
            ? { output_config: { format: { type: "json_schema" as const, schema: request.jsonSchema } } }
            : {}),
        },
        { signal: request.signal },
      );
      stream.on("text", (_delta, textSoFar) => request.onText?.(textSoFar));
      const message = await stream.finalMessage();
      const stop = message.stop_reason as string | null;
      if (stop === "refusal") throw new AiError("declined");
      if (stop === "max_tokens" || stop === "model_context_window_exceeded") throw new AiError("too-long");
      if (stop === "schema_enforcement_failed") throw new AiError("bad-output");
      return {
        text: message.content.map((block) => (block.type === "text" ? block.text : "")).join(""),
        model: message.model,
        usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
      };
    } catch (error) {
      throw fromAnthropicError(error, config, request.signal);
    }
  },

  async listModels(config, signal) {
    try {
      const client = await anthropicClient(config);
      const page = await client.models.list({ limit: 100 }, { signal });
      return page.data.map((model) => ({ id: model.id, label: model.display_name }));
    } catch (error) {
      throw fromAnthropicError(error, config, signal);
    }
  },
};

/* ------------------------------------------- Any OpenAI-compatible service */

export function normaliseBaseUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new AiError("network", { message: "Enter the full address of the API, for example https://openrouter.ai/api/v1" });
  }
  const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocal)) {
    throw new AiError("network", { message: "The address must start with https:// (http:// works only for localhost)." });
  }
  return trimmed;
}

interface ChatChunk {
  choices?: { delta?: { content?: string | null }; message?: { content?: string | null }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
  error?: { message?: string; code?: string | number };
}

const custom: Provider = {
  id: "custom",
  label: "Other (OpenAI-compatible)",
  keyHint: "Works with OpenRouter, Groq, Mistral, Together, Ollama, LM Studio and similar services.",
  preferredModels: [],

  async send(config, request) {
    const base = normaliseBaseUrl(config.baseUrl ?? "");
    const system = [
      request.system,
      request.jsonSchema &&
        `Reply with one JSON object only, no other text. It must match this JSON Schema:\n${JSON.stringify(request.jsonSchema)}`,
    ]
      .filter(Boolean)
      .join("\n\n");
    const post = (extras: object) =>
      call(
        `${base}/chat/completions`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}),
          },
          signal: request.signal,
          body: JSON.stringify({
            model: config.model,
            messages: [...(system ? [{ role: "system", content: system }] : []), ...request.messages],
            stream: true,
            ...extras,
          }),
        },
        config.apiKey,
      );

    let response: Response;
    try {
      response = await post(request.jsonSchema ? { response_format: { type: "json_object" } } : {});
    } catch (error) {
      // Some compatible servers reject response_format. The schema is in the prompt too, so retry without it.
      if (!(request.jsonSchema && error instanceof AiError && error.kind === "unknown")) throw error;
      response = await post({});
    }

    let text = "";
    let finish = "";
    const usage: AiUsage = {};
    const isStream = response.headers.get("content-type")?.includes("text/event-stream");
    const payloads = isStream ? readEvents(response) : [await response.text()];
    for await (const payload of payloads) {
      const chunk = parseEvent<ChatChunk>(payload);
      if (!chunk) continue;
      if (chunk.error) throw new AiError("unknown", { detail: hideKey(chunk.error.message ?? "", config.apiKey) });
      const choice = chunk.choices?.[0];
      const added = choice?.delta?.content ?? choice?.message?.content;
      if (added) {
        text += added;
        request.onText?.(text);
      }
      if (choice?.finish_reason) finish = choice.finish_reason;
      if (chunk.usage) {
        usage.inputTokens = chunk.usage.prompt_tokens;
        usage.outputTokens = chunk.usage.completion_tokens;
      }
    }
    if (finish === "length") throw new AiError("too-long");
    if (finish === "content_filter" && !text) throw new AiError("declined");
    return { text, model: config.model, usage };
  },

  async listModels(config, signal) {
    const base = normaliseBaseUrl(config.baseUrl ?? "");
    const response = await call(
      `${base}/models`,
      { headers: config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}, signal },
      config.apiKey,
    );
    const body = (await response.json()) as { data?: { id: string; name?: string }[] };
    return (body.data ?? []).map((model) => ({ id: model.id, label: model.name ?? model.id }));
  },
};

export const PROVIDERS: Record<ProviderId, Provider> = { gemini, openai, anthropic, custom };
export const PROVIDER_LIST: Provider[] = [gemini, openai, anthropic, custom];
