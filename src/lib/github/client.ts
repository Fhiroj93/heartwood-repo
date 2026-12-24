/**
 * Talks to GitHub from the visitor's browser. Without a token GitHub answers 60 questions an hour for each address on the internet,
 * so every question is counted and nothing is asked twice.
 */

export type GitHubErrorKind = "missing" | "limit" | "token" | "offline" | "busy" | "blocked" | "empty" | "cancelled" | "unknown";

export class GitHubError extends Error {
  constructor(
    readonly kind: GitHubErrorKind,
    message: string,
    /** When the limit starts again, in milliseconds since 1970. */
    readonly resetAt?: number,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}

export interface Meter {
  limit: number;
  left: number;
  resetAt: number;
}

let meter: Meter | null = null;
/** Lives in this variable and nowhere else. A reload forgets it. */
let token = "";
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

export const readMeter = () => meter;
export const hasToken = () => token !== "";
export function watchMeter(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function forgetToken() {
  token = "";
  meter = null;
  tell();
}

function count(response: Response) {
  const [limit, left, reset] = ["limit", "remaining", "reset"].map((name) => Number(response.headers.get(`x-ratelimit-${name}`) ?? Number.NaN));
  if ([limit, left, reset].some(Number.isNaN)) return;
  // Answers can arrive in another order than they were counted.
  const isSameHour = meter && Math.abs(meter.resetAt - reset * 1000) < 5000 && meter.limit === limit;
  meter = { limit, left: isSameHour && meter ? Math.min(meter.left, left) : left, resetAt: reset * 1000 };
  tell();
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, credentials: "omit", referrerPolicy: "no-referrer" });
  } catch {
    if (init.signal?.aborted) throw new GitHubError("cancelled", "Stopped.");
    throw new GitHubError("offline", "I could not reach GitHub. Check your internet connection. Some ad blockers and office networks also block it.");
  }
}

async function failure(response: Response): Promise<GitHubError> {
  const { status, headers } = response;
  const said = ((await response.json().catch(() => null)) as { message?: string } | null)?.message ?? "";
  const reset = Number(headers.get("x-ratelimit-reset")) * 1000;
  const wait = Number(headers.get("retry-after")) * 1000;
  if (status === 401) return new GitHubError("token", "GitHub does not accept this token. Check that you copied all of it and that it has not expired.");
  if ((status === 403 || status === 429) && (headers.get("x-ratelimit-remaining") === "0" || /rate limit/i.test(said))) {
    return new GitHubError("limit", "Your requests to GitHub are used up for this hour.", wait ? Date.now() + wait : reset || undefined);
  }
  if (status === 404) return new GitHubError("missing", "GitHub has no public repository with this address. It may be private, renamed or deleted, or there is a typing mistake in it.");
  if (status === 409) return new GitHubError("empty", "This repository is empty.");
  if (status === 403 || status === 451) return new GitHubError("blocked", "GitHub does not show this repository to the public.");
  if (status >= 500) return new GitHubError("busy", "GitHub has trouble answering right now. Try again in a minute.");
  return new GitHubError("unknown", `GitHub answered with the number ${status}${said ? `: ${said.slice(0, 160)}` : ""}.`);
}

/** Asks the GitHub API. Every call counts against the limit. Returns null when GitHub has nothing to say (204) or is still counting (202). */
export async function ask<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  if (meter && meter.left <= 0 && meter.resetAt > Date.now()) throw new GitHubError("limit", "Your requests to GitHub are used up for this hour.", meter.resetAt);
  const response = await send(`https://api.github.com${path}`, {
    signal,
    headers: { accept: "application/vnd.github+json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  count(response);
  if (response.status === 202 || response.status === 204) return null;
  if (!response.ok) throw await failure(response);
  return (await response.json()) as T;
}

/** Checks a token with a question that does not count, and keeps it in memory when it works. */
export async function acceptToken(value: string, signal?: AbortSignal): Promise<void> {
  const next = value.trim();
  if (!/^[\w-]{20,300}$/.test(next)) throw new GitHubError("token", "This does not look like a GitHub token. It starts with github_pat_ or ghp_.");
  const response = await send("https://api.github.com/rate_limit", { signal, headers: { authorization: `Bearer ${next}` } });
  if (!response.ok) throw await failure(response);
  token = next;
  meter = null;
  count(response);
  tell();
}

/** Opens a file. These requests do not count against the limit. Returns null when the file cannot be read. */
export async function openFile(repo: { owner: string; name: string; branch: string }, path: string, signal?: AbortSignal): Promise<string | null> {
  const address = [repo.owner, repo.name, repo.branch, ...path.split("/")].map(encodeURIComponent).join("/").replace(/%2F/g, "/");
  try {
    const response = await fetch(`https://raw.githubusercontent.com/${address}`, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
    return response.ok ? await response.text() : null;
  } catch {
    if (signal?.aborted) throw new GitHubError("cancelled", "Stopped.");
    return null;
  }
}

export function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new GitHubError("cancelled", "Stopped."));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    if (signal?.aborted) stop();
    else signal?.addEventListener("abort", stop, { once: true });
  });
}
