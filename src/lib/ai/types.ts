export type ProviderId = "gemini" | "openai" | "anthropic" | "custom";

export interface AiConfig {
  provider: ProviderId;
  apiKey: string;
  model: string;
  /** Used only by the "custom" provider, for example https://openrouter.ai/api/v1 */
  baseUrl?: string;
}

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export type JsonSchema = { [key: string]: unknown };

export interface AiRequest {
  system?: string;
  messages: AiMessage[];
  /** Upper limit for the reply, including any hidden "thinking" the model does. */
  maxTokens?: number;
  signal?: AbortSignal;
  /** Called with the whole reply so far each time new text arrives. */
  onText?: (textSoFar: string) => void;
  /** Called when the provider was busy and the request is about to be sent again. */
  onRetry?: () => void;
  /** Ask the provider for JSON that matches this schema. */
  jsonSchema?: JsonSchema;
}

export interface AiUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface AiResult {
  text: string;
  model: string;
  usage: AiUsage;
}

export interface ModelOption {
  id: string;
  label: string;
}

export type AiErrorKind =
  | "key"
  | "quota"
  | "model"
  | "declined"
  | "too-long"
  | "bad-output"
  | "network"
  | "busy"
  | "cancelled"
  | "unknown";

const DEFAULT_MESSAGES: Record<AiErrorKind, string> = {
  key: "The provider did not accept this API key. Check that you copied all of it and that it belongs to the provider you picked.",
  quota:
    "Your key has reached its usage limit. Wait a minute and try again, or check the billing page of your provider.",
  model: "This model is not available for your key. Pick another model from the list.",
  declined: "The model declined to answer this. Try rewording your text or pick another model.",
  "too-long": "The reply was cut off because it got too long. Try again with less text, or pick a larger model.",
  "bad-output": "The model replied in a format we could not read. Trying again usually fixes this.",
  network:
    "We could not reach the provider. Check your internet connection. Some ad blockers also stop these requests.",
  busy: "The provider is busy right now. Wait a few seconds and try again.",
  cancelled: "Stopped.",
  unknown: "Something went wrong while talking to the provider.",
};

export class AiError extends Error {
  readonly kind: AiErrorKind;
  /** What the provider itself said, with any key removed. Useful in a "details" view. */
  readonly detail?: string;
  readonly retryAfterMs?: number;

  constructor(kind: AiErrorKind, options: { detail?: string; retryAfterMs?: number; message?: string } = {}) {
    super(options.message ?? DEFAULT_MESSAGES[kind]);
    this.name = "AiError";
    this.kind = kind;
    this.detail = options.detail;
    this.retryAfterMs = options.retryAfterMs;
  }
}

export function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof DOMException && error.name === "AbortError") return new AiError("cancelled");
  if (error instanceof DOMException && error.name === "TimeoutError") return new AiError("busy");
  if (error instanceof TypeError) return new AiError("network", { detail: error.message });
  return new AiError("unknown", { detail: error instanceof Error ? error.message : String(error) });
}
