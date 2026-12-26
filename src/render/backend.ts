import type { Gpu } from './gpu.js';

export type Backend = 'webgpu' | 'webgl' | '2d';

/**
 * Why a sign draws with 2D where WebGL was wanted: `no-webgl` in a browser without WebGL 2, and
 * `no-context` where the browser has it but this canvas got no context, the page's being taken or
 * the browser refusing one.
 */
export type Fallback = 'no-webgl' | 'no-context';

/** The backend a sign draws with: the one asked for, else the best this page can do. */
export function pickBackend(
  want: Backend | undefined,
  handle: Gpu | null | undefined,
  canWebgl: () => boolean,
): Backend {
  if (want === 'webgpu' && !handle) throw new Error("blinken: backend 'webgpu' needs a gpu handle");
  if (want) return want;
  if (handle) return 'webgpu';
  return canWebgl() ? 'webgl' : '2d';
}

const WEBGL_SLOTS = 12;
let claimed = 0;
const waiting = new Set<() => void>();

/** Claims one of the page's WebGL contexts. Null when all are taken; call the result to give it back. */
export function webglSlot(): (() => void) | null {
  if (claimed >= WEBGL_SLOTS) return null;
  claimed++;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    claimed--;
    for (const fn of [...waiting]) {
      if (claimed >= WEBGL_SLOTS) break;
      waiting.delete(fn);
      fn();
    }
  };
}

/** Calls `fn` once a WebGL slot is given back, earliest asker first. Gives what calls it off. */
export function whenSlotFree(fn: () => void): () => void {
  waiting.add(fn);
  return () => {
    waiting.delete(fn);
  };
}
