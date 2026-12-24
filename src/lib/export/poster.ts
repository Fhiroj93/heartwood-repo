import { site } from "@/config/site";
import type { Facts } from "../facts";
import { count } from "../words";
import { distanceAt } from "../slice/grow";
import { DAY, drawSlice, NIGHT } from "../slice/shared";
import { ageTags } from "../slice/tags";
import { woodFor } from "../slice/wood";

const WIDE = 2400;
const HIGH = 3000;

/** The slice as a picture for a wall or a README: 2400 by 3000 pixels, with its name, its years and its numbers. */
export async function makePoster(facts: Facts, isNight: boolean): Promise<Blob> {
  const wood = await woodFor(facts);
  const { rings } = wood;
  const canvas = document.createElement("canvas");
  canvas.width = WIDE;
  canvas.height = HIGH;
  const ink = canvas.getContext("2d");
  if (!ink || !rings.list.length) throw new Error("There is nothing to draw.");
  const [ground, text, soft] = isNight ? ["#0c1f18", "#dce6d3", "#a3b8a6"] : ["#dce6d3", "#14342a", "#3a574a"];
  const family = getComputedStyle(document.body).fontFamily;
  await document.fonts.ready;

  // The slice is drawn on a canvas of its own, because the painter clears what is below it.
  const slice = document.createElement("canvas");
  slice.width = slice.height = WIDE;
  const place = { x: WIDE / 2, y: 1240, scale: 980 };
  const inner = slice.getContext("2d");
  if (!inner) throw new Error("There is nothing to draw on.");
  drawSlice(inner, { width: WIDE, height: WIDE, density: 2, ...place, turn: 0, grown: 1, ground: 1, ...(isNight ? NIGHT : DAY) }, wood);

  ink.fillStyle = ground;
  ink.fillRect(0, 0, WIDE, HIGH);
  ink.drawImage(slice, 0, 0);

  const angle = 2.6;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const reach = (age: number) => distanceAt(wood, angle, age) * place.scale;
  ink.strokeStyle = text;
  ink.lineWidth = 4;
  ink.beginPath();
  ink.moveTo(place.x, place.y);
  ink.lineTo(place.x + cos * (reach(1) + 110), place.y + sin * (reach(1) + 110));
  ink.stroke();
  ink.font = `750 38px ${family}`;
  ink.textAlign = "center";
  ink.textBaseline = "middle";
  let last = 0;
  for (const tag of ageTags(rings, wood.edges, 12)) {
    const at = reach(tag.age);
    if (at - last < 130) continue;
    last = at;
    const wide = ink.measureText(tag.text).width + 32;
    ink.fillStyle = "#f8e3bd";
    ink.beginPath();
    ink.roundRect(place.x + cos * at - wide / 2, place.y + sin * at - 30, wide, 60, 8);
    ink.fill();
    ink.fillStyle = "#14342a";
    ink.fillText(tag.text, place.x + cos * at, place.y + sin * at + 2);
  }

  const { owner, name } = facts.repo;
  const years = [rings.list[0], rings.list[rings.list.length - 1]].map(({ start }) => new Date(start * 1000).getUTCFullYear());
  ink.textAlign = "left";
  ink.textBaseline = "alphabetic";
  ink.fillStyle = text;
  ink.font = `700 72px ${family}`;
  ink.fillText(`${owner}/`, 140, 2590);
  let size = 250;
  do ink.font = `800 ${(size -= 6)}px ${family}`;
  while (ink.measureText(name).width > WIDE - 280 && size > 60);
  ink.fillText(name, 132, 2600 + size * 0.86);
  ink.font = `500 46px ${family}`;
  ink.fillStyle = soft;
  ink.fillText(`${count(rings.list.length, "ring")}, ${count(rings.commits, "commit")}, ${years[0] === years[1] ? years[0] : `${years[0]} to ${years[1]}`}`, 140, 2925);
  ink.textAlign = "right";
  ink.fillText(new URL(site.url).host, WIDE - 140, 2925);

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made."))), "image/png"));
}
