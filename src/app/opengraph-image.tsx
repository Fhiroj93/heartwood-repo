import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { exampleWood } from "@/lib/slice/example";
import { contour } from "@/lib/slice/plain";

export const alt = "A slice of a tree with one ring for each season of a repository, and the words “Read a repo like a tree.”";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Read when the file loads, so that the picture is made once during the build and not for every visitor.
const font = (weight: number) => readFileSync(join(process.cwd(), `src/app/fonts/national-park-${weight}.ttf`));
const fonts = [500, 800].map((weight) => ({ name: "National Park", data: font(weight), weight: weight as 500 | 800 }));

/** The slice of Express, drawn with plain lines by the server. */
export default function OpengraphImage() {
  const wood = exampleWood();
  const place = { x: 950, y: 366, scale: 428, turn: 0 };
  const shape = (age: number) => contour(wood, age, place, 150);
  return new ImageResponse(
    <div style={{ display: "flex", width: "100%", height: "100%", background: "#dce6d3", color: "#14342a", fontFamily: "National Park" }}>
      <svg width={size.width} height={size.height} viewBox={`0 0 ${size.width} ${size.height}`} style={{ position: "absolute", left: 0, top: 0 }}>
        {[1.16, 1.29, 1.44, 1.61, 1.8, 2.02].map((age) => (
          <path key={age} d={shape(age)} fill="none" stroke="#b9c9b2" strokeWidth={1.6} />
        ))}
        <path d={shape(1.055)} fill="#4c2010" />
        <path d={shape(1)} fill="#7fb387" />
        <path d={shape(0.984)} fill="#e3be86" />
        <path d={shape(0.47)} fill="#c98f5d" />
        <path d={shape(0.2)} fill="#b5703f" />
        {wood.rings.list.map((ring, index) => (
          <path key={ring.start} d={shape(wood.edges[index + 1])} fill="none" stroke="#8a3d1c" strokeWidth={index % 4 === 3 ? 2.6 : 1.3} />
        ))}
      </svg>
      <div style={{ position: "absolute", left: 60, top: 64, display: "flex", flexDirection: "column", fontSize: 116, fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 0.92 }}>
        <span>Read a</span>
        <span>repo like</span>
        <span>a tree.</span>
      </div>
      <div style={{ position: "absolute", left: 64, bottom: 56, width: 400, display: "flex", flexDirection: "column", fontSize: 30, fontWeight: 500, lineHeight: 1.3 }}>
        <span style={{ fontWeight: 800, fontSize: 38 }}>Heartwood</span>
        <span>Every ring is real work.</span>
      </div>
    </div>,
    { ...size, fonts },
  );
}
