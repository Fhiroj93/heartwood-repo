import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { connect, generateJson, generateText } from "@/lib/ai/client";
import { extractJson, schemaFor } from "@/lib/ai/json";
import { normaliseBaseUrl } from "@/lib/ai/providers";
import { readEvents } from "@/lib/ai/sse";
import { AiError, type AiConfig } from "@/lib/ai/types";

const KEY = "secret-key-123456";
const gemini: AiConfig = { provider: "gemini", apiKey: KEY, model: "gemini-x" };
const openai: AiConfig = { provider: "openai", apiKey: KEY, model: "gpt-x" };
const claude: AiConfig = { provider: "anthropic", apiKey: KEY, model: "claude-opus-5-6" };
const custom: AiConfig = { provider: "custom", apiKey: "", model: "llama", baseUrl: "http://localhost:11434/v1/" };
const ask = { messages: [{ role: "user" as const, content: "hi" }] };

function stream(parts: string[], type = "text/event-stream"): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  });
  return new Response(body, { headers: { "content-type": type } });
}
const events = (...items: unknown[]) => stream(items.map((item) => `data: ${JSON.stringify(item)}\n\n`));
const failure = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const geminiText = (text: string, finishReason?: string) => ({ candidates: [{ content: { parts: [{ text }] }, finishReason }] });

function mockFetch(...responses: (Response | Error)[]) {
  const mock = vi.fn<typeof fetch>(async () => {
    const next = responses.shift();
    if (!next) throw new Error("unexpected request");
    if (next instanceof Error) throw next;
    return next;
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}
const bodyOf = (mock: ReturnType<typeof mockFetch>, index = 0) => JSON.parse(String(mock.mock.calls[index][1]?.body));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("event stream", () => {
  it("reads payloads split across chunks, CRLF endings and a missing final blank line", async () => {
    const found: string[] = [];
    for await (const item of readEvents(stream(["da", "ta: one\r\n\r\nevent: x\ndata: tw", "o\ndata: lines\n\n: comment\n\ndata: last"]))) found.push(item);
    expect(found).toEqual(["one", "two\nlines", "last"]);
  });
  it("keeps characters that are split between two chunks", async () => {
    const bytes = new TextEncoder().encode("data: नमस्ते\n\n");
    const body = new ReadableStream({
      start(controller) {
        for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
        controller.close();
      },
    });
    const found: string[] = [];
    for await (const item of readEvents(new Response(body))) found.push(item);
    expect(found).toEqual(["नमस्ते"]);
  });
});

describe("Gemini", () => {
  it("sends the key in a header, never in the address, and hides thoughts", async () => {
    const mock = mockFetch(events({ candidates: [{ content: { parts: [{ text: "secret plan", thought: true }, { text: "Hel" }] } }] }, { ...geminiText("lo", "STOP"), usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 2, thoughtsTokenCount: 5 } }));
    const seen: string[] = [];
    const result = await generateText(gemini, { ...ask, system: "Be kind", onText: (text) => seen.push(text) });
    expect(result).toMatchObject({ text: "Hello", usage: { inputTokens: 3, outputTokens: 7 } });
    expect(seen).toEqual(["Hel", "Hello"]);
    expect(String(mock.mock.calls[0][0])).not.toContain(KEY);
    expect(new Headers(mock.mock.calls[0][1]?.headers).get("x-goog-api-key")).toBe(KEY);
    expect(bodyOf(mock)).toMatchObject({ systemInstruction: { parts: [{ text: "Be kind" }] }, contents: [{ role: "user" }] });
  });
  it("explains a wrong key, a used-up quota, a cut-off reply and a blocked prompt", async () => {
    mockFetch(failure(400, { error: { code: 400, message: `API key ${KEY} not valid`, details: [{ reason: "API_KEY_INVALID" }] } }));
    const wrongKey = await generateText(gemini, ask).catch((error) => error);
    expect(wrongKey).toMatchObject({ kind: "key" });
    expect(wrongKey.detail).not.toContain(KEY);
    mockFetch(failure(429, { error: { message: "quota" } }));
    await expect(generateText(gemini, ask)).rejects.toMatchObject({ kind: "quota" });
    mockFetch(events(geminiText("half", "MAX_TOKENS")));
    await expect(generateText(gemini, ask)).rejects.toMatchObject({ kind: "too-long" });
    mockFetch(events({ promptFeedback: { blockReason: "SAFETY" } }));
    await expect(generateText(gemini, ask)).rejects.toMatchObject({ kind: "declined" });
  });
});

describe("OpenAI", () => {
  it("streams text, asks not to store the conversation and passes the schema", async () => {
    const mock = mockFetch(events({ type: "response.output_text.delta", delta: '{"a":' }, { type: "response.output_text.delta", delta: "1}" }, { type: "response.completed", response: { usage: { input_tokens: 9, output_tokens: 4 } } }));
    const result = await generateJson(openai, { ...ask, schema: z.object({ a: z.number() }) });
    expect(result.data).toEqual({ a: 1 });
    expect(result.usage).toEqual({ inputTokens: 9, outputTokens: 4 });
    expect(bodyOf(mock)).toMatchObject({ store: false, stream: true, text: { format: { type: "json_schema", strict: true } } });
  });
  it("reports cut-off and failed replies", async () => {
    mockFetch(events({ type: "response.incomplete", response: { incomplete_details: { reason: "max_output_tokens" } } }));
    await expect(generateText(openai, ask)).rejects.toMatchObject({ kind: "too-long" });
    mockFetch(events({ type: "response.failed", response: { error: { code: "insufficient_quota", message: "no credit" } } }));
    await expect(generateText(openai, ask)).rejects.toMatchObject({ kind: "quota" });
  });
});

describe("Claude", () => {
  const message = (stop: string, text = "Hello") =>
    stream(
      [
        ["message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5, output_tokens: 1 } } }],
        ["content_block_start", { index: 0, content_block: { type: "text", text: "" } }],
        ["content_block_delta", { index: 0, delta: { type: "text_delta", text } }],
        ["content_block_stop", { index: 0 }],
        ["message_delta", { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 8 } }],
        ["message_stop", {}],
      ].map(([type, data]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...(data as object) })}\n\n`),
    );
  it("streams through the official SDK with the visitor's key", async () => {
    const mock = mockFetch(message("end_turn"));
    vi.stubGlobal("window", {});
    const result = await generateText(claude, { ...ask, system: "Be brief" });
    expect(result).toMatchObject({ text: "Hello", usage: { inputTokens: 5, outputTokens: 8 } });
    expect(String(mock.mock.calls[0][0])).toContain("api.anthropic.com/v1/messages");
    expect(new Headers(mock.mock.calls[0][1]?.headers).get("authorization")).toBe(`Bearer ${KEY}`);
    expect(bodyOf(mock)).toMatchObject({ model: "claude-opus-5-6", system: "Be brief", max_tokens: 16000 });
  });
  it("turns stop reasons and HTTP errors into clear messages", async () => {
    mockFetch(message("refusal"));
    await expect(generateText(claude, ask)).rejects.toMatchObject({ kind: "declined" });
    mockFetch(message("max_tokens"));
    await expect(generateText(claude, ask)).rejects.toMatchObject({ kind: "too-long" });
    mockFetch(failure(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }));
    await expect(generateText(claude, ask)).rejects.toMatchObject({ kind: "key" });
  });
});

describe("compatible services", () => {
  it("retries without response_format when the server rejects it", async () => {
    const mock = mockFetch(failure(400, { error: { message: "response_format is not supported" } }), events({ choices: [{ delta: { content: '{"ok":true}' } }] }));
    const result = await generateJson(custom, { ...ask, schema: z.object({ ok: z.boolean() }) });
    expect(result.data).toEqual({ ok: true });
    expect(String(mock.mock.calls[0][0])).toBe("http://localhost:11434/v1/chat/completions");
    expect(bodyOf(mock, 0).response_format).toBeDefined();
    expect(bodyOf(mock, 1).response_format).toBeUndefined();
    expect(bodyOf(mock, 1).messages[0].content).toContain("JSON Schema");
  });
  it("reads a reply that is not streamed", async () => {
    mockFetch(stream([JSON.stringify({ choices: [{ message: { content: "Hi" }, finish_reason: "stop" }] })], "application/json"));
    await expect(generateText(custom, ask)).resolves.toMatchObject({ text: "Hi" });
  });
  it("only allows plain http on this computer", () => {
    expect(normaliseBaseUrl(" https://openrouter.ai/api/v1/chat/completions ")).toBe("https://openrouter.ai/api/v1");
    expect(() => normaliseBaseUrl("http://example.com/v1")).toThrow(/https/);
    expect(() => normaliseBaseUrl("nonsense")).toThrow(/full address/);
  });
});

describe("retries", () => {
  it("tries again when the provider is busy", async () => {
    vi.useFakeTimers();
    const mock = mockFetch(failure(503, {}), events(geminiText("ok", "STOP")));
    const pending = generateText(gemini, ask);
    await vi.advanceTimersByTimeAsync(2000);
    await expect(pending).resolves.toMatchObject({ text: "ok" });
    expect(mock).toHaveBeenCalledTimes(2);
  });
  it("does not retry a wrong key or a network failure", async () => {
    const mock = mockFetch(new TypeError("Failed to fetch"));
    await expect(generateText(gemini, ask)).rejects.toMatchObject({ kind: "network" });
    expect(mock).toHaveBeenCalledTimes(1);
  });
  it("stops at once when cancelled during a pause", async () => {
    mockFetch(failure(503, {}));
    const controller = new AbortController();
    const pending = generateText(gemini, { ...ask, signal: controller.signal });
    setTimeout(() => controller.abort(), 20);
    await expect(pending).rejects.toMatchObject({ kind: "cancelled" });
  });
});

describe("structured replies", () => {
  it("finds JSON inside fences, sentences and trailing commas", () => {
    expect(extractJson('Sure!\n```json\n{"a": [1, 2,],}\n```')).toEqual({ a: [1, 2] });
    expect(extractJson('Here it is: {"a": "}"} Enjoy.')).toEqual({ a: "}" });
    expect(() => extractJson("no data")).toThrow();
  });
  it("asks the model to repair a reply that does not match, once", async () => {
    const mock = mockFetch(events(geminiText('{"score":"high"}', "STOP")), events(geminiText('{"score":7}', "STOP")));
    const result = await generateJson(gemini, { ...ask, schema: z.object({ score: z.number() }) });
    expect(result.data).toEqual({ score: 7 });
    expect(bodyOf(mock, 1).contents.at(-1).parts[0].text).toContain("score");
    mockFetch(events(geminiText("nope", "STOP")), events(geminiText("still nope", "STOP")));
    await expect(generateJson(gemini, { ...ask, schema: z.object({ score: z.number() }) })).rejects.toBeInstanceOf(AiError);
  });
  it("writes a schema every provider accepts and keeps limits as text", () => {
    const schema = schemaFor(z.object({ score: z.int().min(0).max(100), tags: z.array(z.string().max(20)).min(1).max(5), note: z.string().nullable(), kind: z.enum(["a", "b"]) }));
    const text = JSON.stringify(schema);
    for (const word of ["minimum", "maximum", "maxItems", "maxLength", "$schema", "9007199254740991"]) expect(text).not.toContain(word);
    expect(schema).toMatchObject({ additionalProperties: false, required: ["score", "tags", "note", "kind"] });
    expect(text).toContain("0 to 100");
    expect(text).toContain("1 to 5 items");
  });
});

describe("connecting", () => {
  it("suggests a good default from the models the key can use", async () => {
    mockFetch(new Response(JSON.stringify({ models: [{ name: "models/gemini-3.8-flash", displayName: "Flash", supportedGenerationMethods: ["generateContent"] }, { name: "models/gemini-3.5-flash-lite", displayName: "Lite", supportedGenerationMethods: ["generateContent"] }, { name: "models/gemini-3-image", supportedGenerationMethods: ["generateContent"] }, { name: "models/embedding-1", supportedGenerationMethods: ["embedContent"] }] })));
    const result = await connect(gemini);
    expect(result.suggested).toBe("gemini-3.5-flash-lite");
    expect(result.models.map((model) => model.id)).toEqual(["gemini-3.8-flash", "gemini-3.5-flash-lite"]);
  });
  it("asks for a key before making a request", async () => {
    const mock = mockFetch();
    await expect(connect({ ...gemini, apiKey: "  " })).rejects.toMatchObject({ kind: "key" });
    expect(mock).not.toHaveBeenCalled();
  });
});
