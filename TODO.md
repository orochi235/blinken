# TODO

## Parked

- Authoring an effect's params in the designer: naming a param and picking the settings it changes. Parked 2026-10-24 as more than the lab needs for now; effects declare params in code, as the built-ins do. The section as built is in e294d8a (`lab/compose/designer/ParamsBox.tsx`).

## GPU renderers

What the GPU work left, from the branch's last session (2026-11-04). The design and measurements are in `docs/gpu-renderers.md`.

- Modulators not ported: `dim`, `desaturate` and `flare` ease with CSS cubic-beziers, and a shader needs a WGSL copy of blits's easing, which blits keeps private. Moves not ported: `reel-in` spins letters through glyphs rasterized on the CPU; `melt`, `assemble` and `scatter` push each lit dot to a moving place, which has no closed form per output dot. They run on the CPU on every backend (2026-11-04).
- The lab's thumbnails and slider readouts are pinned to 2D: about 90 canvases on the compose page exhaust WebGL's 12 contexts and starve the main sign. Segment readouts now share one surface (`docs/readouts.md`), but a whole marquee can't join one yet: a surface lays out readouts, not marquee boards, programs and layers (2026-11-04).
- Segment readouts take no effects: segments are mix subjects and a cued layer reaches them (`test/readout-surface.test.ts`), but no readout option cues one (2026-11-04).
- Nixie front wires don't darken the lit numeral where they cross it, as a real tube's do; unlit wires draw only as hairlines in the housing, behind it (2026-11-04).
- An overlay reads every followed element's `getBoundingClientRect` each frame, idle or not, to notice it moving; with hundreds of readouts the layout reads cost (not measured). A surface no longer draws while nothing changes (2026-11-06).
- Segment materials beside LED: Numitron (glowing filaments), flip segments (reflective faces flipped by a magnet) and VFD (blue-green phosphor behind a grid). `src/render/lights.ts`'s `Material` is where they'd go (2026-11-04).
- Custom LCD types, cut from characters the way custom LCD glass is designed: draw a set of characters (a web font's, or SVG paths) over one another in one cell, label each pixel with the characters covering it, and make each connected run of one label a segment; a character then lights exactly the segments whose labels include it. Segments under a minimum area merge into the neighbor sharing their longest edge, at a cost per character the cut should report, and a gap shrinks each so they read apart. Each segment is an irregular filled region, which needs a primitive the renderers don't have yet (a distance-field atlas, say; Nixie cathodes are polylines, `docs/readouts.md`); the result is an ordinary display type. Wanted with a lab page to pick the font and characters and see the cut, the segment count and the losses. Kept out of the readouts build (2026-11-04).
- GPU paths missing tests: the RGBA8 fallback (where `EXT_color_buffer_float` is missing), a layer cued on a gpu mix, and partial weight, params-while-off and seek-past-loop for a layer cued only while on (2026-11-04).
- The shaders compare f32 values at thresholds in `tile`, `neon` and `glitch`, so a dot within one f32 step of a boundary can disagree with the CPU for a frame; sampled times showed none. The WebGPU flicker step loses whole steps after hours of clock (2026-11-04).
- The WebGL blur's taps are `max(1, 3σ/16)` texels apart, so at a large pitch times pixel ratio (around 120 device pixels) it may band; not measured (2026-11-04).
- Every marquee statically imports the GPU modules, so a page that never draws with WebGPU still downloads them: `src/render/webgpu` is 25.5 KB of the 544 KB minified bundle (measured with esbuild's metafile, 2026-11-05); blits's GPU engine, another 59 KB, stays either way, since the built-in effects import `shaderPatch` and a mix takes its engine when made. Splitting it off means `gpu()` loading the module, so a handle built by hand needs a loader call too, or a WebGPU sign that draws nothing until its module lands (2026-11-04).

- A sign reports what it fell back to (`Marquee.backend`) but not why: a `webgl` request that drew in 2D because the page had no WebGL context to give reads the same as a `2d` request. A `fallback` reason beside `backend` (`src/marquee-api.ts`) would let a host or the lab say so. No test plays one program on every available backend and compares the frames; the GPU suite (`test/gpu/`) is where that goes (filed 2026-11-15 from automated review).

## Mechanical readouts

- Mechanical readouts take a canvas each, placed by the page; they don't join a panel or overlay, since those draw lights (2026-11-06).

## Known gaps

- `npm run smoke`'s `stretched` page (a 320 × 63 sign, 20,550 lights) draws at 2–3 fps headless on studio, though its mix and draw report about 54 ms a frame together; where the rest of each frame goes isn't measured (2026-11-05).
- `<blinken-player>` carries the whole runtime, about 195 KB gzipped, whatever its program uses (`docs/player.md`) (2026-11-04).

- The `strokes` face samples each glyph as if it starts on an up-pointing triangle; text placed at an odd column or row draws each triangle flipped, which roughens its strokes, and a scroll by one place shows it every other step (2026-11-04).
- The triangle grid draws no seams between its hexagons: they only describe the tiling. Other tilings (squares cut into four, say) would each be a `triangleAt` of their own (2026-11-04).

- The play page's blits panel pill (`mount()` from `@msb235/blits-panel`, dev only) opens in the top-left corner, over the lab shell's page switcher; it can be dragged off it. Moving its default corner is blits-panel's call (2026-11-06).
- `wave` on a 7-row sign clips a letter's top or bottom row at each step, since the font leaves no spare rows; it reads cleanly from 9 rows up.
- `swarm` on a message about as wide as the sign fills it with in-flight dots, so the scatter reads as a haze rather than separate dots.

## Use labkit's hash links and bare view

weasel's labkit is gaining `@weasel-js/labkit/link` and `bareOf` (weasel batch 2026-11-26, unreleased).
- `packLink`/`unpackLink`/`useHashLink` keep a lab's state in the URL hash. They're versioned: a link
  from a newer version is refused with a report of what was dropped, and an older one goes through
  `migrate`. The codec is JSON or a binary one you supply. Writing the hash never creates undo steps.
- `bareOf` reads `?bare`, `?bare=still[=<ms>]` and `bg` (3, 4, 6 or 8 hex digits), beside labkit's
  `still` and `present`.

Old links with no version prefix read as version 0 and go through `migrate`, so existing shared links
can keep working. Once a weasel release carries this, drop this repo's own copy: `lab/compose/share.ts`, `lab/paint/share.ts` and `base64url.ts`. The packed binary format becomes a `LinkCodec`, with `codecFor` reading older `FORMAT`s. Closes when the
lab uses labkit's.

## Move onto blits' show schema

blits `main` has `@msb235/blits/show` (merged 2026-11-26, unreleased): a plain-data `Show` of `Cue`s,
and `play(mix, show, kinds)`, which cues each one on a mix. Slot cues compile to `mix.arc`. The
planned order across repos is x-xstitch and x-pcb, then beamos, then blinken, then klieg. blits'
`docs/show.md` rewrites this repo's schema as a `Show` and lists what doesn't fit. An effect-level `order` (one arc per group, at a lag) has no field, so it stays a compile step in front of `play`. Closes when this
repo schedules through `play`.
