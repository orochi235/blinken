import { createTicker, type Ticker } from '../ticker.js';
import { drawFlap, drawPlate, drawReel } from './draw.js';
import { type Glyph, type Glyphs, listOf, nameOf, pack, spellOut, stepsFrom } from './glyphs.js';
import { type CellStyle, LOOKS, type MechanicalKind } from './style.js';

export type { Box, DrawnGlyph, Glyph, Glyphs } from './glyphs.js';
export { type CellStyle, LOOKS, type MechanicalKind } from './style.js';

/** What of the look the whole readout shares: the housing, and the room around and between cells. */
type Shared = 'housing' | 'gap' | 'padding';

/** One cell's own look and glyphs, over the readout's. */
export type CellOptions = Partial<Omit<CellStyle, Shared>> & { readonly glyphs?: Glyphs };

export interface MechanicalOptions {
  /** Odometer-style drums turning in a window, split-flap cards falling, or plates turning over. */
  readonly kind: MechanicalKind;
  readonly cells: number;
  /**
   * The glyphs every cell turns through, in order, the first padding an empty cell. Default
   * `0123456789` for a reel, and a blank, A to Z and 0 to 9 for a flap or a plate. A plate shows
   * its glyphs one face after another, each a half turn on, so a two-sided plate turns between two.
   */
  readonly glyphs?: Glyphs;
  /** Cells by index, each with its own glyphs or look: `{ 6: { ink: 'red' } }`, or an array. */
  readonly each?: Readonly<Record<number, CellOptions | undefined>>;
  readonly style?: Partial<CellStyle>;
  readonly value?: string | number | readonly string[];
  /** Which side a short value keeps to. Default right for a reel, left for a flap. */
  readonly align?: 'left' | 'right';
  /** How many glyphs a cell passes a second. Default 12 for a reel, 14 for a flap, 2.5 for a plate. */
  readonly speed?: number;
  /** How long after the cell before it each cell starts, ms. Default 50. */
  readonly stagger?: number;
  /** What a screen reader calls it; its value is read after. */
  readonly label?: string;
  readonly ticker?: Ticker;
}

export interface Mechanical {
  readonly value: string | number | readonly string[];
  /** Turns every cell forward to its glyph of `value`. */
  set(value: string | number | readonly string[]): void;
  /** Changes the look of every cell. */
  setStyle(style: Partial<CellStyle>): void;
  /** Changes the look of cell `cell` alone. */
  setStyle(style: Partial<Omit<CellStyle, Shared>>, cell: number): void;
  destroy(): void;
}

const DEFAULT_GLYPHS: Record<MechanicalKind, string> = {
  reel: '0123456789',
  flap: ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
  plate: ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
};

const DEFAULT_SPEED: Record<MechanicalKind, number> = { reel: 12, flap: 14, plate: 2.5 };

/** A cell's motion: from glyph `from`, a fraction for a reel caught mid-turn, `steps` forward, starting at `at`. */
interface Cell {
  glyphs: readonly Glyph[];
  names: readonly string[];
  own: CellOptions;
  shown: number;
  from: number;
  steps: number;
  at: number;
}

/** The longest frame a reel's blur spans, ms, so a tab coming back doesn't smear a whole turn. */
const MAX_FRAME_MS = 50;

const easeInOut = (u: number) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);

/** How long a reel takes to turn `steps` glyphs at `speed` a second, ms. */
export const reelMs = (steps: number, speed: number) =>
  steps === 0 ? 0 : Math.max(300, (steps * 1000) / speed);

/** Where a reel stands `t` ms into turning `steps` from `from`, as a glyph index. */
export function reelAt(from: number, steps: number, t: number, speed: number): number {
  const ms = reelMs(steps, speed);
  if (ms === 0 || t >= ms) return from + steps;
  return from + steps * easeInOut(Math.max(0, t) / ms);
}

/** How long a plate rocks after landing at full `wobble`, ms. */
export const PLATE_SETTLE_MS = 700;

/** How long a plate takes to turn `steps` faces at `speed` a second and settle, ms. */
export const plateMs = (steps: number, speed: number, wobble: number) =>
  steps === 0 ? 0 : (steps * 1000) / speed + (wobble > 0 ? PLATE_SETTLE_MS : 0);

/**
 * Where a plate stands `t` ms into turning `steps` faces from `from`, as a face index whose
 * fraction is how far through the half turn to the next face: an ease over the turn, then a
 * decaying rock about the face it landed on.
 */
export function plateAt(
  from: number,
  steps: number,
  t: number,
  speed: number,
  wobble: number,
): number {
  if (steps === 0 || t <= 0) return from;
  const turning = (steps * 1000) / speed;
  if (t < turning) return from + steps * easeInOut(t / turning);
  const after = t - turning;
  if (wobble <= 0 || after >= PLATE_SETTLE_MS) return from + steps;
  const decay = Math.exp((-5 * after) / PLATE_SETTLE_MS);
  return from + steps + 0.12 * wobble * decay * Math.sin((after / PLATE_SETTLE_MS) * 3 * Math.PI);
}

/** Which card a flap shows `t` ms into falling `steps` cards from `from`, and how far the next has fallen. */
export function flapAt(
  from: number,
  steps: number,
  t: number,
  speed: number,
): { card: number; phase: number } {
  const per = 1000 / speed;
  if (t <= 0 || steps === 0) return { card: from, phase: 0 };
  const k = Math.floor(t / per);
  if (k >= steps) return { card: from + steps, phase: 0 };
  return { card: from + k, phase: t / per - k };
}

/**
 * Reels, flaps or plates on `canvas`, which fills its CSS box: give it a width and height there, since
 * its pixels follow its box.
 */
export function createMechanical(canvas: HTMLCanvasElement, opts: MechanicalOptions): Mechanical {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('blinken: no 2D context for a mechanical readout');
  const kind = opts.kind;
  const speed = opts.speed ?? DEFAULT_SPEED[kind];
  const stagger = opts.stagger ?? 50;
  const align = opts.align ?? (kind === 'reel' ? 'right' : 'left');
  let shared: Partial<CellStyle> = { ...opts.style };
  const cells: Cell[] = Array.from({ length: opts.cells }, (_, k) => {
    const own = { ...opts.each?.[k] };
    const glyphs = listOf(own.glyphs ?? opts.glyphs ?? DEFAULT_GLYPHS[kind]);
    if (glyphs.length === 0) throw new Error(`blinken: cell ${k} has no glyphs to turn through`);
    return { glyphs, names: glyphs.map(nameOf), own, shown: 0, from: 0, steps: 0, at: 0 };
  });
  const look = (): CellStyle => ({ ...LOOKS[kind], ...shared });
  const styleOf = (c: Cell): CellStyle => ({ ...look(), ...c.own });
  let value: string | number | readonly string[] = opts.value ?? '';
  let now = performance.now();
  /** How long the last frame lasted, ms, which a reel's blur spans. */
  let frame = 0;

  /** Each cell's glyph index for `v`, a name a cell lacks keeping its current one. */
  const targets = (v: typeof value) => {
    const all = [...new Set(cells.flatMap((c) => c.names))];
    const names = pack(spellOut(v, all), cells.length, align, '');
    return cells.map((c, k) => {
      const want = names[k] ?? '';
      const i = want === '' ? 0 : c.names.indexOf(want);
      return i >= 0 ? i : c.names.findIndex((n) => n.toUpperCase() === want.toUpperCase());
    });
  };
  for (const [k, i] of targets(value).entries()) {
    const c = cells[k] as Cell;
    c.shown = c.from = Math.max(0, i);
  }

  /** Where cell `c` stands at `t`: its glyph index, a fraction for a turning reel. */
  const at = (c: Cell, t: number) =>
    kind === 'reel'
      ? reelAt(c.from, c.steps, t - c.at, speed)
      : kind === 'plate'
        ? plateAt(c.from, c.steps, t - c.at, speed, styleOf(c).wobble)
        : flapAt(c.from, c.steps, t - c.at, speed).card;
  const lasts = (c: Cell) =>
    kind === 'reel'
      ? reelMs(c.steps, speed)
      : kind === 'plate'
        ? plateMs(c.steps, speed, styleOf(c).wobble)
        : (c.steps * 1000) / speed;
  const moving = (t: number) => cells.some((c) => c.steps > 0 && t - c.at < lasts(c));

  const draw = () => {
    const scale = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
    const { housing, padding, gap: between } = look();
    ctx.fillStyle = housing;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (cells.length === 0) return;
    const pad = padding * scale;
    const gap = between * scale;
    const w = (canvas.width - 2 * pad - gap * (cells.length - 1)) / cells.length;
    const h = canvas.height - 2 * pad;
    // Before the page lays the canvas out, there is no room to draw cells in.
    if (w <= 0 || h <= 0) return;
    for (const [k, c] of cells.entries()) {
      const box = { x: pad + k * (w + gap), y: pad, w, h };
      const style = styleOf(c);
      const n = c.glyphs.length;
      if (kind === 'reel') {
        const pos = at(c, now);
        drawReel(ctx, c.glyphs, pos, box, style, scale, pos - at(c, now - frame));
      } else if (kind === 'plate') {
        const pos = at(c, now);
        const k = Math.floor(pos);
        const front = c.glyphs[((k % n) + n) % n] as Glyph;
        const back = c.glyphs[(((k + 1) % n) + n) % n] as Glyph;
        drawPlate(ctx, front, back, (pos - k) * Math.PI, box, style, scale);
      } else {
        const { card, phase } = flapAt(c.from, c.steps, now - c.at, speed);
        drawFlap(
          ctx,
          c.glyphs[card % n] as Glyph,
          // At rest a cell shows its own card whole; mid-fall, the next card shows behind.
          c.glyphs[(phase > 0 ? card + 1 : card) % n] as Glyph,
          phase,
          box,
          style,
          scale,
        );
      }
    }
  };

  const ticker = opts.ticker ?? createTicker();
  let stop: (() => void) | null = null;
  const run = () => {
    if (stop) return;
    stop = ticker.add((t) => {
      frame = Math.min(MAX_FRAME_MS, Math.max(0, t - now));
      now = t;
      draw();
      if (!moving(t)) {
        for (const c of cells) {
          c.shown = c.from = Math.round(c.from + c.steps) % c.glyphs.length;
          c.steps = 0;
        }
        stop?.();
        stop = null;
      }
    });
  };

  const resize = () => {
    const scale = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
    draw();
  };
  const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
  watch?.observe(canvas);
  canvas.setAttribute('role', 'img');
  const label = () =>
    canvas.setAttribute(
      'aria-label',
      [opts.label, Array.isArray(value) ? value.join(' ') : String(value)]
        .filter(Boolean)
        .join(': '),
    );
  label();
  resize();

  return {
    get value() {
      return value;
    },
    set(v) {
      value = v;
      label();
      const t = performance.now();
      now = Math.max(now, t);
      for (const [k, i] of targets(v).entries()) {
        const c = cells[k] as Cell;
        if (i < 0) continue;
        const n = c.glyphs.length;
        let here = ((at(c, t) % n) + n) % n;
        // A plate rocking on its face counts as on it, or it would turn a whole round to get back.
        if (kind === 'plate' && Math.abs(here - Math.round(here)) < 0.2)
          here = Math.round(here) % n;
        // A reel caught between glyphs turns on from where it stands, to its glyph ahead.
        const steps = here % 1 === 0 ? stepsFrom(here, i, n) : (((i - here) % n) + n) % n;
        c.from = here;
        c.steps = steps;
        c.at = t + k * stagger;
      }
      run();
    },
    setStyle(style: Partial<CellStyle>, cell?: number) {
      if (cell === undefined) shared = { ...shared, ...style };
      else {
        const c = cells[cell];
        if (c) c.own = { ...c.own, ...style };
      }
      draw();
    },
    destroy() {
      stop?.();
      watch?.disconnect();
    },
  };
}
