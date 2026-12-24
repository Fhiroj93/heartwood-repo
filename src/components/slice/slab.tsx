"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Growth } from "@/lib/github/collect";
import { describeSlice, ringText, ringTitle } from "@/lib/rings/story";
import type { Wood } from "@/lib/slice/grow";
import { Stage, type Reading } from "@/lib/slice/stage";
import { ageTags } from "@/lib/slice/tags";
import { useTheme } from "@/lib/theme";

interface Props {
  /** Null while the repository is being read. A young tree stands there until the history arrives. */
  growth: Growth | null;
  isReading: boolean;
  stepsDone: number;
}

/** The slice on the first screen, with its string of years, the hand lens and the sign. The Stage moves all of it. */
export function Slab({ growth, isReading, stepsDone }: Props) {
  const { theme } = useTheme();
  const picture = useRef<HTMLCanvasElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const edge = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const string = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLOListElement>(null);
  const lens = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLCanvasElement>(null);
  const sign = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const [wood, setWood] = useState<Wood | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const labels = useMemo(() => (wood ? ageTags(wood.rings, wood.edges) : []), [wood]);

  useEffect(() => {
    const parts = { picture: picture.current, probe: probe.current, edge: edge.current, host: host.current, string: string.current, tags: tags.current, lens: lens.current, glass: glass.current, sign: sign.current };
    if (!parts.picture || !parts.probe || !parts.edge || !parts.host || !parts.string || !parts.tags || !parts.lens || !parts.glass || !parts.sign) return;
    const made = new Stage(parts as ConstructorParameters<typeof Stage>[0], { onWood: setWood, onRead: setReading });
    stage.current = made;
    return () => made.stop();
  }, []);

  useEffect(() => stage.current?.setNight(theme === "dark"), [theme]);
  useEffect(() => stage.current?.tagsChanged(), [labels]);
  useEffect(() => {
    if (growth) void stage.current?.show(growth);
    else if (isReading) void stage.current?.wait(stepsDone);
  }, [growth, isReading, stepsDone]);

  const rings = wood?.rings ?? null;
  const ring = reading && rings ? rings.list[reading.ring] : null;
  const title = ring && rings ? ringTitle(ring, rings.unit) : "";
  const text = ring ? ringText(ring) : "";
  const name = growth ? `${growth.repo.owner}/${growth.repo.name}` : "";

  return (
    <div className="slab">
      <canvas ref={picture} className="slab-picture" aria-hidden="true" />
      <div ref={probe} className="slab-probe" />
      <div ref={edge} className="slab-edge" />
      <div ref={string} className="slab-string" aria-hidden="true" />
      <ol ref={tags} className="slab-tags" aria-hidden="true">
        {labels.map(({ text: label, age }) => (
          <li key={`${label}-${age}`} data-age={age}>
            <span>{label}</span>
          </li>
        ))}
      </ol>
      <div
        ref={host}
        className="slab-host"
        role="slider"
        tabIndex={rings?.list.length ? 0 : -1}
        aria-label={rings && name ? `Rings of ${name}. ${describeSlice(name, rings)}` : "The slice is not here yet"}
        aria-valuemin={1}
        aria-valuemax={Math.max(1, rings?.list.length ?? 1)}
        aria-valuenow={(reading?.ring ?? 0) + 1}
        aria-valuetext={ring ? `${title}. ${reading?.why ? `${reading.why}. ` : ""}${text}` : "No ring chosen"}
      />
      <div ref={lens} className="lens" aria-hidden="true">
        <canvas ref={glass} />
      </div>
      <div ref={sign} className="sign" aria-hidden="true">
        {reading?.why && <p className="sign-why">{reading.why}</p>}
        <p className="sign-title">{title}</p>
        <p>{text}</p>
      </div>
    </div>
  );
}
