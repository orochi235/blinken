import { watched } from '@msb235/blits';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMarquee } from '@/marquee.js';
import { FADE } from '@/optics.js';
import { createThumbnail } from '@/thumbnail.js';
import { createTicker } from '@/ticker.js';

let frames: FrameRequestCallback[];
let canceled: number;
let observers: { fire: (on: boolean) => void; observing: number }[];
let arcs: number;

/** Runs the frame requested last at `now`. */
const frame = (now: number) => (frames.shift() as FrameRequestCallback)(now);

/** A canvas whose 2D context does nothing but count the dots it is asked to draw. */
const fakeCanvas = () => {
  const ctx = new Proxy(
    {},
    {
      get: (_, key) => (key === 'arc' ? () => arcs++ : () => {}),
      set: () => true,
    },
  );
  return {
    getContext: () => ctx,
    style: {},
    width: 0,
    height: 0,
    parentElement: { clientWidth: 160, clientHeight: 56 },
  } as unknown as HTMLCanvasElement;
};

beforeEach(() => {
  frames = [];
  canceled = 0;
  observers = [];
  arcs = 0;
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => canceled++);
  vi.stubGlobal('document', { createElement: fakeCanvas });
  vi.stubGlobal('devicePixelRatio', 2);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      readonly record: { fire: (on: boolean) => void; observing: number };
      constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
        this.record = { fire: (on) => cb([{ isIntersecting: on }]), observing: 0 };
        observers.push(this.record);
      }
      observe() {
        this.record.observing++;
      }
      disconnect() {
        this.record.observing = 0;
      }
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createTicker', () => {
  it('calls everything added from one animation frame, and stops when emptied', () => {
    const ticker = createTicker();
    const seen: string[] = [];
    const offA = ticker.add(() => seen.push('a'));
    const offB = ticker.add(() => seen.push('b'));
    expect(frames).toHaveLength(1);
    frame(16);
    expect(seen).toEqual(['a', 'b']);
    expect(frames).toHaveLength(1);
    offA();
    offB();
    expect(ticker.size).toBe(0);
    expect(canceled).toBe(1);
    ticker.add(() => {});
    expect(frames).toHaveLength(2);
  });

  it('calls the rest when one throws', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ticker = createTicker();
    const seen: string[] = [];
    ticker.add(() => {
      throw new Error('boom');
    });
    ticker.add(() => seen.push('b'));
    frame(16);
    expect(seen).toEqual(['b']);
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it('ticks on every other 60 Hz frame at 30 fps', () => {
    const ticker = createTicker({ fps: 30 });
    const at: number[] = [];
    ticker.add((now) => at.push(now));
    for (let i = 1; i <= 6; i++) frame(i * (1000 / 60));
    expect(at.map(Math.round)).toEqual([17, 50, 83]);
  });
});

describe('createMarquee on a shared ticker', () => {
  it('runs every sign on it from one animation frame', () => {
    const ticker = createTicker();
    const a = createMarquee({} as HTMLCanvasElement, { draw: false, ticker });
    const b = createMarquee({} as HTMLCanvasElement, { draw: false, ticker });
    expect(ticker.size).toBe(2);
    expect(frames).toHaveLength(1);
    a.destroy();
    b.destroy();
    expect(ticker.size).toBe(0);
  });
});

describe('createThumbnail', () => {
  const listed = (name: string) =>
    watched()
      .entries()
      .filter((e) => e.name === name).length;

  it('says why its sign draws with 2D', () => {
    const fallbackOf = (backend?: '2d' | 'webgl', of = fakeCanvas()) => {
      const { marquee, destroy } = createThumbnail(of, { effect: 'scroll', backend });
      const { fallback } = marquee;
      expect(marquee.backend).toBe('2d');
      destroy();
      return fallback;
    };
    expect(fallbackOf('2d')).toBeNull();
    expect(fallbackOf()).toBe('no-webgl');
    vi.stubGlobal('WebGL2RenderingContext', class {});
    const canvas = fakeCanvas();
    const ctx = canvas.getContext('2d');
    canvas.getContext = ((type: string) => (type === '2d' ? ctx : null)) as never;
    expect(fallbackOf(undefined, canvas)).toBe('no-context');
    expect(fallbackOf('webgl', canvas)).toBe('no-context');
    expect(fallbackOf('2d', canvas)).toBeNull();
  });

  it('passes the backend through to its sign, and needs a handle for webgpu', () => {
    const thumb = createThumbnail(fakeCanvas(), { effect: 'scroll', backend: '2d' });
    expect(thumb.marquee.backend).toBe('2d');
    thumb.destroy();
    expect(() => createThumbnail(fakeCanvas(), { effect: 'scroll', backend: 'webgpu' })).toThrow(
      /needs a gpu handle/,
    );
  });

  it('loops its effect, drawing as it goes, and unlists its mix when destroyed', async () => {
    const ticker = createTicker();
    const thumb = createThumbnail(fakeCanvas(), { effect: 'scroll', ticker });
    expect(listed('thumbnail scroll')).toBe(1);
    expect(thumb.marquee.board.cols).toBe(32);
    expect(thumb.playing).toBe(true);

    let now = 16;
    frame(now);
    const length = thumb.marquee.pass()?.length ?? 0;
    expect(length).toBeGreaterThan(0);
    let wrapped = false;
    let was = 0;
    while (now < length * 1.5) {
      now += 50;
      frame(now);
      // A pass ends on a promise, so the next is cued a frame after it settles.
      await new Promise((r) => setTimeout(r, 0));
      const at = thumb.marquee.pass()?.at ?? 0;
      if (at < was) wrapped = true;
      was = at;
    }
    expect(wrapped).toBe(true);
    expect(arcs).toBeGreaterThan(0);

    thumb.destroy();
    expect(listed('thumbnail scroll')).toBe(0);
    expect(ticker.size).toBe(0);
    expect(observers[0]?.observing).toBe(0);
  });

  it('comes off the ticker while out of view and back on in view', () => {
    const ticker = createTicker();
    const one = createThumbnail(fakeCanvas(), { effect: 'hold', ticker });
    const two = createThumbnail(fakeCanvas(), { effect: 'flip', ticker });
    expect(ticker.size).toBe(2);
    observers[0]?.fire(false);
    expect(one.playing).toBe(false);
    expect(ticker.size).toBe(1);
    observers[1]?.fire(false);
    expect(ticker.size).toBe(0);
    expect(canceled).toBe(1);
    observers[0]?.fire(true);
    expect(one.playing).toBe(true);
    expect(ticker.size).toBe(1);
    one.destroy();
    two.destroy();
    expect(ticker.size).toBe(0);
    expect(two.playing).toBe(false);
  });

  it('draws a still once, lit, then leaves the ticker', () => {
    const ticker = createTicker();
    const canvas = fakeCanvas();
    const still = createThumbnail(canvas, { effect: 'hold', text: 'HI', ticker, still: 100 });
    expect(ticker.size).toBe(1);
    frame(16);
    expect(arcs).toBeGreaterThan(0);
    expect(ticker.size).toBe(0);
    expect(still.playing).toBe(false);
    still.destroy();
  });

  it('plays a still on from its moment, and holds wherever it got to', () => {
    const ticker = createTicker();
    const t = createThumbnail(fakeCanvas(), { effect: 'scroll', text: 'HI', ticker, still: 500 });
    frame(16);
    expect(ticker.size).toBe(0);
    t.play(true);
    frame(32);
    frame(332);
    expect(ticker.size).toBe(1);
    const reached = t.marquee.pass()?.at ?? 0;
    expect(reached).toBeGreaterThan(500);
    t.play(false);
    frame(632);
    expect(ticker.size).toBe(0);
    expect(t.marquee.pass()?.at).toBeCloseTo(reached, 0);
    t.destroy();
  });

  it('draws again after a resize once paused, though it was made playing', () => {
    const resized: (() => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          resized.push(cb);
        }
        observe() {}
        disconnect() {}
      },
    );
    const ticker = createTicker();
    const t = createThumbnail(fakeCanvas(), { effect: 'scroll', text: 'HI', ticker });
    frame(16);
    t.play(false);
    frame(32);
    expect(ticker.size).toBe(0);
    for (const fire of resized) fire();
    expect(ticker.size).toBe(1);
    frame(48);
    expect(ticker.size).toBe(0);
    t.play(true);
    expect(ticker.size).toBe(1);
    t.destroy();
  });

  it('fades its dots as a sign does while a still plays, and not once it holds again', () => {
    const t = createThumbnail(fakeCanvas(), { effect: 'scroll', text: 'HI', still: 500 });
    const fade = vi.spyOn(t.marquee, 'setFade');
    t.play(true);
    expect(fade).toHaveBeenLastCalledWith(FADE);
    t.play(false);
    expect(fade).toHaveBeenLastCalledWith({ rise: 0, fall: 0 });
    t.destroy();
  });

  it('shares one ticker at 30 fps by default', () => {
    const one = createThumbnail(fakeCanvas(), { effect: 'hold' });
    const two = createThumbnail(fakeCanvas(), { effect: 'roll', text: 'HI', face: 'slim' });
    expect(frames).toHaveLength(1);
    one.destroy();
    two.destroy();
  });
});
