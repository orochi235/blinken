import type { ArcVoice, Handle, Mix, OwnerHandle } from '@msb235/blits';
import { type ArcCue, type Kind, play, type Piece as ShowPiece } from '@msb235/blits/show';
import type { Pose, Subject } from './board.js';
import { kindOf, kindsFor, paramsOf, type Staging } from './kinds.js';
import { MODULATORS } from './modulators/index.js';
import { SLOTS, type Slot } from './moves/index.js';
import { groupsOf, type Order, type Placed, rowsToShow } from './orders.js';
import { duration } from './params.js';
import {
  type Piece,
  piecesOf,
  type SlotPieces,
  type StagedPiece,
  stagePiece,
  type Wait,
  type Warning,
} from './pieces.js';
import type { EffectParam } from './tuning.js';

/** A message's coming on, standing and going, as pieces in each slot: plain data. */
export interface EffectSpec {
  readonly name: string;
  readonly about?: string;
  readonly enter?: SlotPieces;
  readonly active?: SlotPieces;
  readonly exit?: SlotPieces;
  /**
   * How long `active` plays, ms; an active piece with an `ms` setting left unset plays one pass
   * over it. Default: an active move's own length, else 0.
   */
  readonly hold?: number;
  /** A crossfade across each boundary, ms. Default 0. */
  readonly blend?: number;
  /** An order over the whole effect: one arc per group, each started a lag after the last. */
  readonly order?: Order;
  /** What a scene playing it can tune, by name. */
  readonly params?: Readonly<Record<string, EffectParam>>;
}

/**
 * An effect as the show that plays it: an arc cue per group, each at its start on the owner's
 * clock, whose pieces are its moves and modulators as data. `kindsOf` gives the kinds that make
 * their voices, from `staging`.
 */
export interface StagedEffect {
  readonly cues: readonly ArcCue[];
  /** What its kinds read besides their params. */
  readonly staging: Staging;
  /** How long it keeps the sign, from the owner's 0. */
  readonly ms: number;
  /**
   * Where each part plays, from the owner's 0. With a lag the groups' parts overlap, so `enter`
   * runs until every group has come on, `exit` from the first group going, and `active` only while
   * every group stands: none at all when the lag spans the hold.
   */
  readonly parts: Readonly<Record<Slot, Stretch>>;
  readonly warnings: readonly Warning[];
  /** Where it waits for input and plays on again, from the owner's 0, in time order. */
  readonly stops: readonly Stop[];
  /** Per part, the longest its lights may take to go dark, where a piece in it limits that. */
  readonly falls: Readonly<Partial<Record<Slot, number>>>;
}

/** A moment a pass paced by input waits at, or with `release`, plays on from. */
export interface Stop {
  readonly at: number;
  readonly release?: true;
}

/** A stretch of time, ms: where it starts and how long it lasts. */
export interface Stretch {
  readonly start: number;
  readonly ms: number;
}

/**
 * Where a pass paced by input waits: every rest at which the paced dots show something new since the
 * last stop kept, or since the effect began, so no press shows nothing, and the release of every
 * group of dots whose rests were kept. Groups sharing a moment, as every group does at a lag of 0,
 * share its stop.
 */
function stopsOf(waits: readonly (Wait & { readonly from: number })[]): Stop[] {
  const frame = (t: number) => waits.flatMap((w) => w.show(t - w.from));
  const rests = [...new Set(waits.flatMap((w) => w.rests.at.map((r) => w.from + r)))].sort(
    (a, b) => a - b,
  );
  let last = frame(0);
  const kept = rests.filter((t) => {
    const now = frame(t);
    if (now.every((v, i) => v === last[i])) return false;
    last = now;
    return true;
  });
  const releases = new Set(
    waits
      .filter((w) => w.rests.at.some((r) => kept.includes(w.from + r)))
      .map((w) => w.from + w.rests.release),
  );
  return [
    ...kept.map((at) => ({ at })),
    ...[...releases].map((at) => ({ at, release: true as const })),
  ].sort((a, b) => a.at - b.at);
}

const lengthOf = (v: ArcVoice<Subject, Pose>) => v.duration ?? v.patch.duration;

const onCells = (piece: Piece) => 'mod' in piece && MODULATORS[piece.mod].on === 'cells';

/**
 * An effect staged for a message in a color: its cues, how long it lasts, and what to warn about.
 * `hold` overrides the effect's own. Staged for the gpu engine (`gpu`), its moves are shader
 * patches where they can be. `scene` is the number its pieces carry, for a program to tell its
 * scenes' pieces apart.
 */
export function stageEffect(
  effect: EffectSpec,
  at: Placed,
  hex: number,
  hold?: number,
  gpu = false,
  scene = 0,
): StagedEffect {
  const groups = effect.order ? groupsOf(effect.order, at) : [at.board.dots];
  const lag = duration(effect.order?.lag) ?? 0;
  const span = (groups.length - 1) * lag;
  const given = duration(hold) ?? duration(effect.hold);
  const lists = SLOTS.map((slot) => piecesOf(effect[slot]));
  const pieceAt = (s: number, i: number) => (lists[s] ?? [])[i] as Piece;
  // An enter move leaves the message standing, and an exit move starts from it standing.
  const hasMove = (s: number) => (lists[s] ?? []).some((p) => 'move' in p);
  const joins = { from: hasMove(0), to: hasMove(2) };
  const stageAll = (subjects: readonly Subject[], keep: (piece: Piece) => boolean) =>
    SLOTS.map((slot, s) =>
      (lists[s] ?? [])
        .filter(keep)
        .map((piece) => stagePiece(piece, slot, at, subjects, given, joins, gpu)),
    );
  // Every piece staged once on the first group gives the warnings and the part lengths.
  const first = stageAll(groups[0] ?? [], () => true);
  const warnings: Warning[] = [];
  if (at.cut.length > 0) {
    const rows = rowsToShow(at.board, at.text);
    warnings.push({
      text: `${at.label ?? 'the message'} in the ${at.text.face.name} face runs off a ${at.board.rows}-row sign; a sign ${rows} rows tall shows all of it`,
      rows,
    });
  }
  SLOTS.forEach((slot, s) => {
    const pieces = first[s] ?? [];
    pieces.forEach((p, i) => {
      for (const w of p.warnings) warnings.push({ ...w, piece: i });
    });
    if (pieces.filter((p) => p.writes.includes('tint')).length > 1)
      warnings.push({ slot, text: `two pieces in ${slot} set tint` });
  });
  const lengths = first.map((pieces) => Math.max(0, ...pieces.map((p) => lengthOf(p.voice))));
  const activeMoves = (first[1] ?? []).flatMap((p, i) =>
    'move' in pieceAt(1, i) ? [lengthOf(p.voice)] : [],
  );
  const held = given ?? Math.max(0, ...activeMoves);
  const [enter = 0, , exit = 0] = lengths;
  const ms = span + enter + held + exit;

  /** An arc of each slot's pieces, kept by `keep`, a `pin` piece in every part holding it to the shared lengths. */
  const arcOf = (
    group: number,
    keep: (piece: Piece) => boolean,
    pin: ShowPiece,
    active: number,
    start: number,
    name: string | undefined,
  ): ArcCue => {
    const cue: { -readonly [K in Slot]?: ShowPiece[] } = {};
    SLOTS.forEach((slot, s) => {
      if (lists[s]?.length === 0) return;
      const length = s === 1 ? active : (lengths[s] as number);
      const pieces = (lists[s] ?? []).flatMap((piece, i) => {
        if (!keep(piece)) return [];
        const length = first[s]?.[i]?.voice.duration;
        return [
          {
            kind: kindOf(piece),
            params: paramsOf(piece, { scene, group, slot }),
            ...(length !== undefined && { length }),
          },
        ];
      });
      cue[slot] = [{ ...pin, length }, ...pieces];
    });
    return {
      ...(name !== undefined && { name }),
      ...(start !== 0 && { start }),
      ...cue,
      hold: active,
      blend: duration(effect.blend) ?? 0,
    };
  };

  const total = Math.max(1, ms);
  const dots = (piece: Piece) => !onCells(piece);
  const staged = groups.map((subjects, g) =>
    g === 0
      ? first.map((pieces, s) => pieces.filter((_, i) => dots(pieceAt(s, i))))
      : stageAll(subjects, dots),
  );
  const cellPieces = first.some((pieces, s) => pieces.some((_, i) => onCells(pieceAt(s, i))));
  const count = groups.length + (cellPieces ? 1 : 0);
  const nameOf = (i: number) => (count > 1 ? String(i) : undefined);
  // The scene color spans each group's arc as one piece layered into every part.
  const cues = groups.map((_, g) =>
    arcOf(
      g,
      dots,
      { kind: 'color', params: { scene, group: g, hex, ms: total } },
      held,
      g * lag,
      nameOf(g),
    ),
  );
  // Border cells are one subject set for the whole effect: one arc, its active over every group's.
  if (cellPieces)
    cues.push(
      arcOf(
        0,
        onCells,
        { kind: 'blank', params: { scene, ms: total } },
        held + span,
        0,
        nameOf(groups.length),
      ),
    );
  const staging: Staging = { at, groups, hold: given, joins, gpu };
  const parts = {
    enter: { start: 0, ms: enter + span },
    active: { start: enter + span, ms: Math.max(0, held - span) },
    exit: { start: enter + held, ms: exit + span },
  };
  // Each group waits a lag after the last, and within a group a piece's own order puts off its
  // dots' rests by their delay.
  const starts = [0, enter, enter + held];
  const waits = staged.flatMap((slots, g) =>
    slots.flatMap((pieces, s) =>
      pieces.flatMap(({ waits = [] }) =>
        waits.map((w) => ({ ...w, from: (starts[s] as number) + g * lag + w.delay })),
      ),
    ),
  );
  const stops = stopsOf(waits);
  const falls: Partial<Record<Slot, number>> = {};
  SLOTS.forEach((slot, s) => {
    const limits = (first[s] ?? []).flatMap((p) => (p.fall === undefined ? [] : [p.fall]));
    if (limits.length > 0) falls[slot] = Math.min(...limits);
  });
  return { cues, staging, ms, parts, warnings, stops, falls };
}

/**
 * Plays a staged effect's show under `owner`, on an owner of its own; its arc is named `name`, or
 * each of several `name` and its index.
 */
export function cueEffect(
  m: Mix<Subject, Pose>,
  owner: OwnerHandle<Subject>,
  staged: StagedEffect,
  name: string,
): Handle<Subject> {
  const cues = staged.cues.map((cue) => ({
    ...cue,
    name: cue.name === undefined ? name : `${name} ${cue.name}`,
  }));
  return play(m, { cues }, kindsOf(staged), { owner });
}

/** The kind names a staged effect's pieces play. */
export const namesOf = (staged: StagedEffect): string[] =>
  staged.cues.flatMap((cue) =>
    SLOTS.flatMap((slot) => {
      const part = cue[slot];
      return part === undefined ? [] : (Array.isArray(part) ? part : [part]).map((p) => p.kind);
    }),
  );

/** The kinds that play a staged effect's show. */
export const kindsOf = (staged: StagedEffect): Record<string, Kind<Subject, Pose>> =>
  kindsFor(() => staged.staging, namesOf(staged));
