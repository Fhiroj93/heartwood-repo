"use client";

import { useTheme } from "@/lib/theme";

/** Turns the light. The small slice in the button is lit from the side where the light stands. */
export function DayNight() {
  const { theme, setTheme } = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button type="button" className="day-night" onClick={() => void setTheme(next)} aria-label={next === "dark" ? "Switch to night" : "Switch to day"}>
      <svg viewBox="0 0 26 26" aria-hidden="true">
        <g>
          <circle cx="13" cy="13" r="10.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
          <path d="M13 2.500a10.5 10.5 0 0 1 0 21Z" fill="currentColor" />
          <path d="M13 7.200a5.8 5.8 0 0 0 0 11.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </g>
      </svg>
    </button>
  );
}
