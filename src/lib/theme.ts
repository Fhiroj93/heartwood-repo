"use client";

import { useCallback, useSyncExternalStore } from "react";

export type Theme = "light" | "dark";
const KEY = "theme";

/**
 * Put this in a <script> inside <head>. It runs before the first paint, so a visitor who chose
 * dark never sees a flash of light.
 */
export const themeScript = `(function(){try{var t=localStorage.getItem("${KEY}")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";var d=document.documentElement;d.dataset.theme=t;d.style.colorScheme=t})()`;

function current(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function hasChoice(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

function subscribe(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  // Follow the device until the visitor makes a choice of their own.
  const media = matchMedia("(prefers-color-scheme: dark)");
  const follow = () => void (hasChoice() || apply(media.matches ? "dark" : "light"));
  media.addEventListener("change", follow);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", follow);
  };
}

export function useTheme() {
  const theme = useSyncExternalStore<Theme>(subscribe, current, () => "light");

  /** Pass an animation to run it as a page-wide transition. It is skipped for visitors who prefer less motion. */
  const setTheme = useCallback(async (next: Theme, animate?: () => void) => {
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // The choice still applies until the page reloads.
    }
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!animate || calm || !document.startViewTransition) return apply(next);
    const transition = document.startViewTransition(() => apply(next));
    try {
      await transition.ready;
      animate();
    } catch {
      // The browser skipped the transition. The theme has already changed.
    }
  }, []);

  return { theme, setTheme };
}
