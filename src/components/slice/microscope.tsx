"use client";

import { useEffect, useRef } from "react";
import type { Facts } from "@/lib/facts";
import { Plate, type PlateSpot } from "@/lib/slice/plate";
import { woodFor } from "@/lib/slice/wood";
import { useTheme } from "@/lib/theme";

/** One round plate beside a chapter of the report. */
export function Microscope({ facts, spot, label }: { facts: Facts; spot: PlateSpot; label: string }) {
  const { theme } = useTheme();
  const canvas = useRef<HTMLCanvasElement>(null);
  const plate = useRef<Plate | null>(null);
  const isNight = theme === "dark";

  useEffect(() => {
    let isCurrent = true;
    void woodFor(facts).then((wood) => {
      const chapter = canvas.current?.closest("section");
      if (isCurrent && canvas.current && chapter) plate.current = new Plate(canvas.current, chapter, wood, spot, document.documentElement.dataset.theme === "dark");
    });
    return () => {
      isCurrent = false;
      plate.current?.stop();
      plate.current = null;
    };
  }, [facts, spot]);

  useEffect(() => plate.current?.setNight(isNight), [isNight]);

  return (
    <div className="microscope">
      <canvas ref={canvas} role="img" aria-label={label} />
    </div>
  );
}
