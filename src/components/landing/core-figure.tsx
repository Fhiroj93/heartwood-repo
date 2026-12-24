"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { EXAMPLES } from "@/data/examples";
import { useReading } from "@/lib/reader/store";
import { CORE_REACH, coreAngle, coreNotes, spread, type CoreNote } from "@/lib/slice/core";
import { distanceAt, type Wood } from "@/lib/slice/grow";
import { DAY, drawSlice } from "@/lib/slice/shared";
import { woodFor } from "@/lib/slice/wood";

const THICK = 112;

function drawRod(canvas: HTMLCanvasElement, wood: Wood, length: number) {
  const ink = canvas.getContext("2d");
  const density = Math.min(devicePixelRatio, 2);
  if (!ink || !length) return;
  canvas.width = Math.round(length * density);
  canvas.height = Math.round(THICK * density);
  const angle = coreAngle(wood);
  const scale = canvas.width / (distanceAt(wood, angle, 1) * CORE_REACH);
  // One pixel up or down turns a little, about as much as on the edge of the real slice.
  drawSlice(ink, { width: canvas.width, height: canvas.height, density, x: 0, y: 0, scale, turn: 0, grown: 1, ...DAY, ground: 0, core: { angle, spread: 1.15 / scale, start: 0, length: scale } }, wood);
}

/** A rod from the pith to the bark of the example, with notes on thin lines, like a figure in a field guide. */
export function CoreFigure() {
  const figure = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { growth } = useReading();
  const [notes, setNotes] = useState<CoreNote[]>([]);
  const [length, setLength] = useState(0);
  const [isUpright, setUpright] = useState(false);

  useEffect(() => {
    if (!growth || growth.repo.name !== EXAMPLES[0].name || !figure.current) return;
    let isCurrent = true;
    let observer: ResizeObserver | null = null;
    void woodFor(growth).then((wood) => {
      const box = figure.current;
      if (!isCurrent || !box) return;
      setNotes(coreNotes(wood));
      observer = new ResizeObserver(() => {
        const upright = box.clientWidth < 760;
        const next = upright ? 640 : box.clientWidth;
        setUpright(upright);
        setLength(next);
        if (canvas.current) drawRod(canvas.current, wood, next);
      });
      observer.observe(box);
    });
    return () => {
      isCurrent = false;
      observer?.disconnect();
    };
  }, [growth]);

  // Beside an upright rod all notes stand in one column. Along a level one they take turns above and below.
  const places = notes.map(({ at }) => at * length);
  const sideOf = (index: number) => (isUpright ? 0 : index % 2);
  const wide = isUpright ? 104 : 232;
  const spots = [0, 1].map((side) => spread(places.filter((_, index) => sideOf(index) === side), wide + (isUpright ? 0 : 28), isUpright ? 40 : 0, length - wide));

  return (
    <div ref={figure} className="core" data-upright={isUpright || undefined} style={{ "--length": `${length}px`, "--thick": `${THICK}px` } as CSSProperties}>
      <div className="core-rod">
        <canvas ref={canvas} role="img" aria-label="A rod of wood from the middle of the tree to its bark" />
      </div>
      <ol>
        {notes.map(({ title, text }, index) => {
          const side = sideOf(index);
          const place = spots[side][notes.slice(0, index).filter((_, before) => sideOf(before) === side).length] ?? 0;
          return (
            <li key={title} data-side={side ? "below" : "above"} style={{ "--place": `${place}px`, "--from": `${places[index]}px`, "--shift": `${places[index] - place}px` } as CSSProperties}>
              <h3>{title}</h3>
              <p>{text}</p>
              <i aria-hidden="true" />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
