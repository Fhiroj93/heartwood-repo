"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AiError, toAiError, type AiConfig, type ModelOption, type ProviderId } from "./types";

/**
 * Where the visitor's key lives.
 *
 * By default it is only a variable in this tab: reload the page and it is gone.
 * If the visitor ticks "remember", it goes to sessionStorage, which the browser clears when the tab closes.
 * It is never written to localStorage, cookies, URLs or logs, and never sent to our server.
 */
const STORAGE_KEY = "ai-session";

let current: AiConfig | null = null;
let restored = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function read(): AiConfig | null {
  if (!restored && typeof window !== "undefined") {
    restored = true;
    try {
      const saved = window.sessionStorage.getItem(STORAGE_KEY);
      if (saved) current = JSON.parse(saved) as AiConfig;
    } catch {
      current = null;
    }
  }
  return current;
}

export function saveAiSession(config: AiConfig, remember: boolean) {
  restored = true;
  current = config;
  try {
    if (remember) window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private browsing can block storage. The key still works until the page reloads.
  }
  notify();
}

export function forgetAiSession() {
  restored = true;
  current = null;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing was stored.
  }
  notify();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The connected provider, or null. Components re-render when it changes. */
export function useAiSession(): AiConfig | null {
  return useSyncExternalStore(subscribe, read, () => null);
}

export type ConnectStatus = "idle" | "checking" | "connected" | "error";

/** Form state for a "connect your AI" panel. Each site draws its own panel around this. */
export function useAiConnect() {
  const session = useAiSession();
  const [provider, setProviderState] = useState<ProviderId>(session?.provider ?? "gemini");
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(session?.baseUrl ?? "");
  const [customModel, setCustomModel] = useState("");
  const [remember, setRemember] = useState(false);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<AiError | null>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  const setProvider = useCallback((next: ProviderId) => {
    request.current?.abort();
    setProviderState(next);
    setApiKey("");
    setModels([]);
    setError(null);
    setChecking(false);
  }, []);

  const submit = useCallback(async (): Promise<boolean> => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    setError(null);
    const draft: AiConfig = {
      provider,
      apiKey: apiKey.trim(),
      model: customModel.trim(),
      ...(provider === "custom" ? { baseUrl: baseUrl.trim() } : {}),
    };
    try {
      // Loaded on demand, so visitors who never use AI do not download it.
      const { connect } = await import("./client");
      const { models: found, suggested } = await connect(draft, controller.signal);
      const model = draft.model || suggested;
      if (!model) throw new AiError("model", { message: "Type the name of the model you want to use." });
      setModels(found);
      saveAiSession({ ...draft, model }, remember);
      setApiKey("");
      return true;
    } catch (caught) {
      const failure = toAiError(caught);
      if (failure.kind !== "cancelled") setError(failure);
      return false;
    } finally {
      if (request.current === controller) setChecking(false);
    }
  }, [apiKey, baseUrl, customModel, provider, remember]);

  const chooseModel = useCallback(
    (model: string) => {
      const active = read();
      if (active) saveAiSession({ ...active, model }, remember || isRemembered());
    },
    [remember],
  );

  const disconnect = useCallback(() => {
    request.current?.abort();
    forgetAiSession();
    setModels([]);
    setApiKey("");
    setError(null);
  }, []);

  const status: ConnectStatus = checking ? "checking" : error ? "error" : session ? "connected" : "idle";

  return {
    session,
    status,
    error,
    provider,
    setProvider,
    apiKey,
    setApiKey,
    baseUrl,
    setBaseUrl,
    customModel,
    setCustomModel,
    remember,
    setRemember,
    models,
    submit,
    chooseModel,
    disconnect,
  };
}

function isRemembered(): boolean {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}
