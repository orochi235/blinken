# Handoff

What a session picking up blinken needs that the code and `TODO.md` don't already say. Written
2026-10-24, updated 2026-12-24.

## State

- A fleet node's stale `../blits` sibling can fail move-shader tests that pass on npm blits 1.0
  (seen 2026-11-04 on a node other than msb-uai, which passed); pin `--node` when a GPU run
  must match.

## How the lab runs

- The lab and forge take `@weasel-js/*` from npm unless `alpo link weasel` serves them from
  `~/src/weasel`'s built `dist` (see `~/src/alpo/README.md`; `ALPO_WEASEL=npm` opts out for one
  run). Linked, a package changed in weasel needs `npm run build -w @weasel-js/<pkg>` before the
  lab sees it, and another session's stale `dist` can break the lab with "does not provide an
  export named …"; rebuild that package.

- `npm run forge` serves the forge workshop (`@weasel-js/forge`) on port 4887: each piece alone, with
  controls, from the stories in `forge/stories`. Linked, its workshop comes from the weasel
  checkout but its vite plugin still loads from npm.

## Decisions made in conversation

- Every piece of UI made here, library or lab, gets a forge story in `forge/stories` in the same
  change (2026-11-06). A component reading a page's store gets that store from context, so its story
  provides one of its own that saves nothing: see `ComposeStore.tsx`, `designer-bench.tsx` and the
  `Paint*`/`Transitions*` stories in `forge/stories`.
- A readout's faceplate stays opaque on the `clear` housing; as a veil it read the same as `face: 'none'` (2026-11-09, `src/render/housing.ts`).
- Clicking a node on the effects diagram no longer switches its view: jumping to `signal`, which has no step boxes, made a click-then-drag impossible (2026-11-10, c5d125e).
- A sign on a light page uses `housing: 'clear'`: unlit sockets are a gray veil standing out from
  white and black by the same L*, and lights go over it. No `light` housing and no blend-mode
  attribute; a backing or a blend is the page's CSS (2026-11-05).

- Every prefs setting carries a tooltip explanation, no ⓘ icons (all projects).
- Consumers of the user's own libraries build against the sibling checkout by default.
- `phase per step` is shown in τ, rates in Hz, shares in percent (display `scale`).
- Unanswered: which "layer motif" redesign the user meant (slot piece cards or the Layers
  panel), and whether to add a compound icon button (primary icon with an inset copy action)
  to weasel ui for the share buttons, which don't exist there yet.
