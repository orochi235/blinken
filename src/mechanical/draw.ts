import { blurSamples } from './blur.js';
import type { Box, Glyph } from './glyphs.js';
import type { CellStyle } from './style.js';

/** `g` centered in `box`, `scale` CSS pixels to a device pixel. */
export function drawGlyph(
  ctx: CanvasRenderingContext2D,
  g: Glyph,
  box: Box,
  style: CellStyle,
  scale: number,
) {
  if (typeof g !== 'string') {
    g.draw(ctx, box, style);
    return;
  }
  if (g.trim() === '') return;
  const px = box.h * style.size;
  ctx.font = `${style.weight} ${px}px ${style.font}`;
  ctx.fillStyle = style.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const wide = ctx.measureText(g).width;
  // A word wider than its card is squeezed to fit, as a printed card would be set narrow.
  const room = box.w - 4 * scale;
  const squeeze = wide > room ? room / wide : 1;
  ctx.save();
  ctx.translate(box.x + box.w / 2, box.y + box.h / 2 + px * 0.04);
  ctx.scale(squeeze, 1);
  ctx.fillText(g, 0, 0);
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, b: Box, r: number) {
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, Math.max(0, Math.min(r, b.w / 2, b.h / 2)));
}

/** The glyphs on a drum standing at `pos`, foreshortened toward the window's top and bottom. */
function drawDrum(
  ctx: CanvasRenderingContext2D,
  glyphs: readonly Glyph[],
  pos: number,
  box: Box,
  style: CellStyle,
  scale: number,
) {
  const n = glyphs.length;
  // The window shows one glyph and `peek` of each neighbor: the drum's half-turn spans that much.
  const pitch = box.h / (1 + 2 * style.peek);
  const radius = box.h / 2;
  const mid = box.y + box.h / 2;
  for (let j = Math.floor(pos) - 2; j <= Math.floor(pos) + 3; j++) {
    const arc = ((j - pos) * pitch) / radius;
    if (Math.abs(arc) >= Math.PI / 2) continue;
    const g = glyphs[((j % n) + n) % n] as Glyph;
    const y = mid + radius * Math.sin(arc);
    const squash = Math.cos(arc);
    ctx.save();
    ctx.translate(0, y);
    ctx.scale(1, squash);
    drawGlyph(ctx, g, { x: box.x, y: -pitch / 2, w: box.w, h: pitch }, style, scale);
    ctx.restore();
  }
}

/**
 * A reel at `pos`, a glyph index that may fall between two: the drum turns upward as `pos` grows,
 * its glyphs foreshortened and darkened toward the window's top and bottom. A reel that turned
 * `travel` glyphs this frame blurs along that turn once it passes `BLUR_FROM`.
 */
export function drawReel(
  ctx: CanvasRenderingContext2D,
  glyphs: readonly Glyph[],
  pos: number,
  box: Box,
  style: CellStyle,
  scale: number,
  travel = 0,
) {
  const samples = blurSamples(pos, travel);
  ctx.save();
  roundRect(ctx, box, style.radius * scale);
  ctx.fillStyle = style.face;
  ctx.fill();
  ctx.clip();
  if (samples.length === 1) drawDrum(ctx, glyphs, pos, box, style, scale);
  else {
    // Each position over the face at its weight: where ghosts overlap this runs a little dimmer
    // than their true mean, which averaging whole drums on a layer matched at five times the cost.
    const alpha = ctx.globalAlpha;
    for (const s of samples) {
      ctx.globalAlpha = alpha * s.weight;
      drawDrum(ctx, glyphs, s.pos, box, style, scale);
    }
    ctx.globalAlpha = alpha;
  }
  if (style.shade > 0) {
    const fall = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
    const edge = `rgba(0,0,0,${style.shade})`;
    fall.addColorStop(0, edge);
    fall.addColorStop(0.32, 'rgba(0,0,0,0)');
    fall.addColorStop(0.68, 'rgba(0,0,0,0)');
    fall.addColorStop(1, edge);
    ctx.fillStyle = fall;
    ctx.fillRect(box.x, box.y, box.w, box.h);
  }
  ctx.restore();
}

/** The half of `g`'s card above or below its hinge, drawn whole and clipped. */
function half(
  ctx: CanvasRenderingContext2D,
  g: Glyph,
  box: Box,
  top: boolean,
  style: CellStyle,
  scale: number,
) {
  const h = box.h / 2;
  const part = { x: box.x, y: top ? box.y : box.y + h, w: box.w, h };
  ctx.save();
  ctx.beginPath();
  ctx.rect(part.x, part.y, part.w, part.h);
  ctx.clip();
  roundRect(ctx, box, style.radius * scale);
  ctx.fillStyle = style.face;
  ctx.fill();
  drawGlyph(ctx, g, box, style, scale);
  ctx.restore();
}

/**
 * A flap turning from card `from` to card `to`, `phase` 0 to 1 through the fall: `to`'s top half
 * shows behind as `from`'s top half folds down to the hinge, then `to`'s bottom half folds down
 * over `from`'s.
 */
export function drawFlap(
  ctx: CanvasRenderingContext2D,
  from: Glyph,
  to: Glyph,
  phase: number,
  box: Box,
  style: CellStyle,
  scale: number,
) {
  const hinge = box.y + box.h / 2;
  const settled = phase >= 1 || from === to;
  half(ctx, to, box, true, style, scale);
  half(ctx, settled ? to : from, box, false, style, scale);
  if (!settled && phase > 0) {
    const fold = Math.cos(phase * Math.PI);
    const top = fold > 0;
    ctx.save();
    ctx.translate(0, hinge);
    ctx.scale(1, Math.abs(fold));
    ctx.translate(0, -hinge);
    half(ctx, top ? from : to, box, top, style, scale);
    if (style.shade > 0) {
      ctx.fillStyle = `rgba(0,0,0,${style.shade * (1 - Math.abs(fold))})`;
      ctx.fillRect(box.x, top ? box.y : hinge, box.w, box.h / 2);
    }
    ctx.restore();
  }
  if (style.split) {
    ctx.fillStyle = style.split;
    ctx.fillRect(box.x, hinge - scale / 2, box.w, Math.max(1, scale));
  }
}

/**
 * A plate turned `turn` radians about its horizontal axis from showing `front` (0) to showing
 * `back` (π), each face read upright: the face foreshortens toward side on, where the plate's
 * edge shows `depth` thick, and the face darkens as it turns from the viewer. A `turn` a little
 * below 0 or past π is a plate rocking on landing.
 */
export function drawPlate(
  ctx: CanvasRenderingContext2D,
  front: Glyph,
  back: Glyph,
  turn: number,
  box: Box,
  style: CellStyle,
  scale: number,
) {
  const r = style.radius * scale;
  // The slot the plate turns in, which shows past it while it stands side on.
  ctx.save();
  roundRect(ctx, box, r);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fill();
  ctx.restore();

  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const face = c >= 0 ? front : back;
  const tall = box.h * Math.abs(c);
  const edge = Math.min(box.h, style.depth * scale) * Math.abs(s);
  const mid = box.y + box.h / 2;
  // The edge shows on the side the plate's near half tips toward.
  const faceMid = mid + (s * c >= 0 ? -edge / 2 : edge / 2);
  if (edge > 0.5) {
    const y = s * c >= 0 ? faceMid + tall / 2 : faceMid - tall / 2 - edge;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x + r / 2, y, box.w - r, edge);
    ctx.fillStyle = style.face;
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fill();
    ctx.restore();
  }
  if (tall < 0.5) return;
  ctx.save();
  ctx.translate(0, faceMid);
  ctx.scale(1, Math.abs(c));
  ctx.translate(0, -mid);
  roundRect(ctx, box, r);
  ctx.fillStyle = style.face;
  ctx.fill();
  ctx.clip();
  drawGlyph(ctx, face, box, style, scale);
  if (style.shade > 0) {
    // Lit from above: a face tipping up catches it, one tipping down falls into shadow.
    const tip = s * Math.sign(c || 1);
    const dark = style.shade * (1 - Math.abs(c));
    const sheen = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
    sheen.addColorStop(0, `rgba(255,255,255,${Math.max(0, -tip) * style.shade * 0.25 + 0.06})`);
    sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, `rgba(0,0,0,${Math.max(0, tip) * style.shade * 0.4 + 0.1})`);
    ctx.fillStyle = sheen;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    if (dark > 0) {
      ctx.fillStyle = `rgba(0,0,0,${dark})`;
      ctx.fillRect(box.x, box.y, box.w, box.h);
    }
  }
  ctx.restore();
}
