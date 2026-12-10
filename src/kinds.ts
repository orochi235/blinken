import { type ArcVoice, patch } from '@msb235/blits';
import type { Json, Kind, KindVoice } from '@msb235/blits/show';
import type { Pose, Subject } from './board.js';
import { solid } from './modulators/color.js';
import { MODULATORS, type ModulatorName } from './modulators/index.js';
import { type Joins, MOVES, type MoveName, type Slot } from './moves/index.js';
import type { Order, Placed } from './orders.js';
import { type ParamValue, values } from './params.js';
import { type Piece, type StagedPiece, stagePiece } from './pieces.js';

/** A modulator setting `tint` outweighs the scene color rather than averaging with it evenly. */
const TINT_WEIGHT = 3;

/** The voice a staged piece plays as, its tint outweighing the scene color. */
export const weighed = ({ voice, writes }: StagedPiece): ArcVoice<Subject, Pose> =>
  writes.includes('tint') && voice.weight === undefined ? { ...voice, weight: TINT_WEIGHT } : voice;

/** What a staged effect's kinds read besides their params: the message, its groups, and its hold. */
export interface Staging {
  readonly at: Placed;
  /** The dots of each group, in the order the effect's own order starts them. */
  readonly groups: readonly (readonly Subject[])[];
  readonly hold: number | undefined;
  readonly joins: Joins;
  readonly gpu: boolean;
}

/** Where a piece plays, in its params: the scene a program numbers it by, its group and its slot. */
export interface PieceAt {
  readonly scene: number;
  readonly group: number;
  readonly slot: Slot;
}

/** A piece's kind name: its move or modulator, marked as which, since the two share names. */
export const kindOf = (piece: Piece): string =>
  'move' in piece ? `move:${piece.move}` : `mod:${piece.mod}`;

/** A piece's params as a show carries them: where it plays, its settings, and its order or spread. */
export function paramsOf(piece: Piece, where: PieceAt): Record<string, Json> {
  const out: Record<string, Json> = { ...where };
  // Every setting, defaults included, so two pieces that play alike carry the same data.
  const thing = 'move' in piece ? MOVES[piece.move] : MODULATORS[piece.mod];
  const settings = values(thing, piece.params as never) as Record<string, Json>;
  // An `ms` left unset stays unset: in `active` it means one pass over the hold.
  if (piece.params?.ms === undefined) delete settings.ms;
  if (Object.keys(settings).length > 0) out.settings = settings;
  if ('move' in piece && piece.order) out.order = piece.order as unknown as Json;
  if ('mod' in piece && piece.spread) out.spread = piece.spread as unknown as Json;
  return out;
}

/** The piece a kind's name and params describe. */
function pieceOf(kind: string, params: { readonly [key: string]: Json }): Piece {
  const settings = params.settings as Readonly<Record<string, ParamValue>> | undefined;
  const name = kind.slice(kind.indexOf(':') + 1);
  if (kind.startsWith('move:'))
    return {
      move: name as MoveName,
      ...(params.order && { order: params.order as unknown as Order }),
      ...(settings && { params: settings }),
    };
  return {
    mod: name as ModulatorName,
    ...(params.spread && { spread: params.spread as unknown as Order }),
    ...(settings && { params: settings }),
  };
}

type Kinds = Record<string, Kind<Subject, Pose>>;

/**
 * The kinds a staged effect's show plays: each move and modulator, the scene color (`color`) and
 * the cells' placeholder (`blank`). `staging` is per scene, by the number a piece's params carry.
 */
export function kindsFor(staging: (scene: number) => Staging, names: Iterable<string>): Kinds {
  const kinds: Kinds = {
    color: (p) => {
      const s = staging(p.scene as number);
      return {
        patch: solid(p.ms as number, p.hex as number, s.gpu),
        subjects: s.groups[p.group as number] ?? [],
      };
    },
    blank: (p) => ({
      patch: patch<Subject, Pose>(p.ms as number, () => ({}), { writes: [] }),
      subjects: staging(p.scene as number).at.board.cells,
    }),
  };
  for (const name of names) {
    if (Object.hasOwn(kinds, name)) continue;
    kinds[name] = (p) => {
      const s = staging(p.scene as number);
      const piece = pieceOf(name, p);
      const staged = stagePiece(
        piece,
        p.slot as Slot,
        s.at,
        s.groups[p.group as number] ?? [],
        s.hold,
        s.joins,
        s.gpu,
      );
      return weighed(staged) as KindVoice<Subject, Pose>;
    };
  }
  return kinds;
}
