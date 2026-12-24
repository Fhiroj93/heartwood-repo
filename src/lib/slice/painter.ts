import { seeded } from "../random";
import { ANGLES, STEPS, type Wood } from "./grow";
import { fragmentShader, MAX_CRACKS, MAX_KNOTS, MAX_SCARS, vertexShader } from "./shader";

export interface View {
  /** Size of the picture in real pixels, and how many of them make one CSS pixel. */
  width: number;
  height: number;
  density: number;
  /** Where the pith is, in real pixels. */
  x: number;
  y: number;
  /** Real pixels for the average radius of the slice. */
  scale: number;
  turn: number;
  /** 0 to 1: how much of the tree is there. */
  grown: number;
  /** Direction towards the light in radians. 0 is right, a quarter turn is down. */
  light: number;
  /** 0 is day, 1 is night. */
  night: number;
  /** Length of the shadow. 1 is as long as the radius. */
  shadow: number;
  /** 0 to 1: strength of the lines on the ground around the slice. */
  ground: number;
  lens?: { x: number; y: number; radius: number; zoom: number; open: number };
  /** The ring that is being read. Values between two rings are allowed while the light moves. */
  pick?: { ring: number; strength: number };
  /** Shows a straight core instead of the round slice: its angle, the angle per pixel, the first pixel and the length. */
  core?: { angle: number; spread: number; start: number; length: number };
}

type Uniforms = Record<string, WebGLUniformLocation | null>;

/** What the shader looks things up in. The place in this list is the number of the texture unit. */
const TEXTURES = ["ages", "rings", "lookup", "rayAngles", "rayStrength", "noise"] as const;
type Texture = (typeof TEXTURES)[number];

const LOOKUP = 2048;
const NOISE = 256;

/** Owns one graphics context and draws any number of views with it. Copy the result to a canvas of your own. */
export class Painter {
  readonly canvas = document.createElement("canvas");
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly at: Uniforms = {};
  private readonly textures: Partial<Record<Texture, WebGLTexture>> = {};
  private wood: Wood | null = null;

  /** Throws when the browser has no WebGL 2. Use the plain drawing then. The shader is only handed over here, see `begin`. */
  private constructor() {
    const gl = this.canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
    if (!gl) throw new Error("No WebGL 2");
    this.gl = gl;
    this.program = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertexShader], [gl.FRAGMENT_SHADER, fragmentShader]] as const) {
      const shader = gl.createShader(kind);
      if (!shader) throw new Error("No shader");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(this.program, shader);
    }
    gl.linkProgram(this.program);
  }

  /**
   * Compiling can take seconds on a slow computer. Browsers do it beside the page,
   * but the first question about the result stops everything until it is there. So this waits until it is ready.
   */
  static async make(): Promise<Painter> {
    const painter = new Painter();
    const { gl, program } = painter;
    const beside = gl.getExtension("KHR_parallel_shader_compile");
    // Ten seconds at most, in case a driver never says that it is done.
    for (let turn = 0; beside && turn < 400 && !gl.isContextLost() && !gl.getProgramParameter(program, beside.COMPLETION_STATUS_KHR); turn++) await new Promise((next) => setTimeout(next, 25));
    painter.begin();
    return painter;
  }

  /** The same with a pause, for the moment after the graphics card was taken away. */
  static makeNow(): Painter {
    const painter = new Painter();
    painter.begin();
    return painter;
  }

  private begin() {
    const { gl, program } = this;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const logs = (gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader));
      throw new Error([gl.getProgramInfoLog(program), ...logs].filter(Boolean).join("\n") || "The program did not link");
    }
    gl.useProgram(program);
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(program, i)?.name.replace(/\[0\]$/, "");
      if (name) this.at[name] = gl.getUniformLocation(program, name);
    }
    TEXTURES.forEach((name, unit) => {
      this.textures[name] = gl.createTexture();
      gl.uniform1i(this.at[name] ?? null, unit);
    });
    this.fillNoise();
  }

  get isLost() {
    return this.gl.isContextLost();
  }

  private bind(name: Texture) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + TEXTURES.indexOf(name));
    gl.bindTexture(gl.TEXTURE_2D, this.textures[name] ?? null);
  }

  private fill(name: Texture, width: number, height: number, data: Float32Array, channels: 1 | 2 | 4) {
    const { gl } = this;
    this.bind(name);
    const [inside, outside] = channels === 1 ? [gl.R32F, gl.RED] : channels === 2 ? [gl.RG32F, gl.RG] : [gl.RGBA32F, gl.RGBA];
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, inside, width, height, 0, outside, gl.FLOAT, data);
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.NEAREST);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  }

  private fillNoise() {
    const { gl } = this;
    const random = seeded("wood");
    const data = Uint8Array.from({ length: NOISE * NOISE }, () => Math.floor(random() * 256));
    this.bind("noise");
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, NOISE, NOISE, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.REPEAT);
  }

  /** Hands the shape and the rings of a tree to the graphics card. */
  setWood(wood: Wood) {
    if (this.wood === wood) return;
    this.wood = wood;
    const { gl, at } = this;
    const { edges, rings, rays, knots, cracks, scars, table } = wood;
    const count = Math.max(1, rings.list.length);
    this.fill("ages", STEPS, ANGLES, table, 1);

    const commits = rings.list.map((ring) => ring.commits);
    const usual = [...commits].sort((a, b) => a - b)[Math.floor(commits.length * 0.6)] || 1;
    const data = new Float32Array(count * 4);
    rings.list.forEach((ring, index) => data.set([edges[index], edges[index + 1], Math.max(0, 1 - ring.commits / usual) ** 1.6, ring.scar], index * 4));
    this.fill("rings", count, 1, data, 4);

    const lookup = new Float32Array(LOOKUP);
    for (let i = 0, ring = 0; i < LOOKUP; i++) {
      const age = i / LOOKUP;
      while (ring < count - 1 && age >= edges[ring + 1]) ring++;
      lookup[i] = ring + (age - edges[ring]) / Math.max(1e-6, edges[ring + 1] - edges[ring]);
    }
    this.fill("lookup", LOOKUP, 1, lookup, 1);

    // For every direction: who is the nearest person, and where exactly is their ray?
    const nearest = new Float32Array(LOOKUP * 2);
    const turn = Math.PI * 2;
    if (rays.length) {
      for (let i = 0; i < LOOKUP; i++) {
        const angle = ((i + 0.5) / LOOKUP) * turn;
        let best = 0;
        let shortest = 9;
        rays.forEach((ray, index) => {
          const away = Math.abs(((angle - ray.angle + Math.PI * 3) % turn) - Math.PI);
          if (away < shortest) [best, shortest] = [index, away];
        });
        nearest.set([best, rays[best].angle / turn], i * 2);
      }
    }
    this.fill("rayAngles", LOOKUP, 1, nearest, 2);
    const strength = new Float32Array(count * Math.max(1, rays.length));
    rays.forEach((ray, index) => strength.set(ray.strength, index * count));
    this.fill("rayStrength", count, Math.max(1, rays.length), strength, 1);

    const knotData = new Float32Array(MAX_KNOTS * 4);
    knots.slice(0, MAX_KNOTS).forEach(({ angle, distance, size, age }, index) => knotData.set([Math.cos(angle) * distance, Math.sin(angle) * distance, size, age], index * 4));
    gl.uniform4fv(at.knots, knotData);
    const crackData = new Float32Array(MAX_CRACKS * 4);
    cracks.slice(0, MAX_CRACKS).forEach(({ angle, from, width, bend }, index) => crackData.set([angle, from, width, bend], index * 4));
    gl.uniform4fv(at.cracks, crackData);
    const scarData = new Float32Array(MAX_SCARS * 3);
    scars.slice(0, MAX_SCARS).forEach(({ angle, ring, width }, index) => scarData.set([angle, edges[ring + 1], width], index * 3));
    gl.uniform3fv(at.scars, scarData);
    gl.uniform4i(at.counts, count, Math.min(MAX_KNOTS, knots.length), Math.min(MAX_CRACKS, cracks.length), rays.length);
    gl.uniform1f(at.life, rings.life);
  }

  /** Draws and returns the canvas. Use it at once: the next view overwrites it. */
  paint(view: View): HTMLCanvasElement {
    const { gl, at, canvas } = this;
    // Growing the drawing surface is slow, so it only ever gets larger. The view is drawn into its top left corner.
    if (canvas.width < view.width || canvas.height < view.height) {
      canvas.width = Math.max(canvas.width, view.width);
      canvas.height = Math.max(canvas.height, view.height);
    }
    const { lens, pick, core } = view;
    gl.viewport(0, canvas.height - view.height, view.width, view.height);
    gl.uniform2f(at.canvas, view.width, view.height);
    gl.uniform1f(at.bottom, canvas.height - view.height);
    gl.uniform1f(at.density, view.density);
    gl.uniform2f(at.centre, view.x, view.y);
    gl.uniform1f(at.scale, view.scale);
    gl.uniform1f(at.turn, view.turn);
    gl.uniform1f(at.grown, view.grown);
    gl.uniform2f(at.light, Math.cos(view.light), Math.sin(view.light));
    gl.uniform1f(at.night, view.night);
    gl.uniform1f(at.shadow, view.shadow);
    gl.uniform1f(at.ground, view.ground);
    gl.uniform4f(at.lens, lens?.x ?? 0, lens?.y ?? 0, lens?.radius ?? 1, lens?.zoom ?? 1);
    gl.uniform1f(at.lensOn, lens?.open ?? 0);
    gl.uniform2f(at.pick, pick?.ring ?? -10, pick?.strength ?? 0);
    gl.uniform4f(at.core, core?.angle ?? 0, core?.spread ?? 0, core?.start ?? 0, core?.length ?? 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas;
  }

  /** Draws a view and copies it into a canvas on the page. */
  paintInto(target: CanvasRenderingContext2D, view: View) {
    const source = this.paint(view);
    target.clearRect(0, 0, view.width, view.height);
    target.drawImage(source, 0, 0, view.width, view.height, 0, 0, view.width, view.height);
  }
}
