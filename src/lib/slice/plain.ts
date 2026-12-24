import { distanceAt, type Wood } from "./grow";
import type { View } from "./painter";

/** The slice with ordinary lines: for browsers without WebGL 2, for the icon and for the picture in link previews. */

interface Place {
  x: number;
  y: number;
  scale: number;
  turn: number;
}

const TURN = Math.PI * 2;

/** The outline of the wood at one age, as an SVG path. */
export function contour(wood: Wood, age: number, { x, y, scale, turn }: Place, points = 120): string {
  let path = "";
  for (let i = 0; i < points; i++) {
    const angle = (i / points) * TURN;
    const distance = distanceAt(wood, angle - turn, Math.min(1, age)) * scale * Math.max(1, age);
    path += `${i ? "L" : "M"}${(x + Math.cos(angle) * distance).toFixed(1)} ${(y + Math.sin(angle) * distance).toFixed(1)}`;
  }
  return `${path}Z`;
}

export function drawPlain(target: CanvasRenderingContext2D, view: View, wood: Wood) {
  const { width, height, density, lens, grown, night, pick } = view;
  const zoom = lens ? lens.zoom : 1;
  const place: Place = { x: lens ? lens.x + (view.x - lens.x) * zoom : view.x, y: lens ? lens.y + (view.y - lens.y) * zoom : view.y, scale: view.scale * zoom, turn: view.turn };
  const fill = (age: number, colour: string) => {
    target.fillStyle = colour;
    target.fill(new Path2D(contour(wood, age, place)));
  };
  target.clearRect(0, 0, width, height);
  fill(grown * 1.05, night > 0.5 ? "#3f1c0e" : "#5a2713");
  if (wood.rings.life > 0) fill(grown, "#6fa877");
  fill(grown * 0.985, night > 0.5 ? "#a98a5e" : "#e3be86");
  if (grown > 0.47) fill(0.47, night > 0.5 ? "#7d5233" : "#c08a5c");
  target.strokeStyle = "#8a3d1c";
  target.lineWidth = density * (lens ? 1.6 : 0.8);
  wood.rings.list.forEach((_, index) => {
    if (wood.edges[index + 1] > grown) return;
    const line = new Path2D(contour(wood, wood.edges[index + 1], place));
    if (pick && Math.round(pick.ring) === index) {
      target.save();
      target.strokeStyle = "#f8e3bd";
      target.lineWidth = density * 4;
      target.stroke(line);
      target.restore();
    }
    target.stroke(line);
  });
  target.fillStyle = "#25100a";
  for (const { angle, distance, size, age } of wood.knots) {
    if (age > grown) continue;
    target.beginPath();
    target.arc(place.x + Math.cos(angle + place.turn) * distance * place.scale, place.y + Math.sin(angle + place.turn) * distance * place.scale, size * place.scale, 0, TURN);
    target.fill();
  }
}
