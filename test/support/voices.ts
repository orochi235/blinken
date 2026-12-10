import type { ArcVoice } from '@msb235/blits';
import type { Piece } from '@msb235/blits/show';
import type { Pose, Subject } from '@/board.js';
import { kindsOf, type StagedEffect } from '@/effects.js';

/** The voices a part of one of `staged`'s cues plays, as its kinds make them. */
export function voicesOf(staged: StagedEffect, part: unknown): ArcVoice<Subject, Pose>[] {
  const kinds = kindsOf(staged);
  const pieces = (part === undefined ? [] : Array.isArray(part) ? part : [part]) as Piece[];
  return pieces.map(
    (p) =>
      (kinds[p.kind] as NonNullable<(typeof kinds)[string]>)(p.params ?? {}, {
        length: p.length,
        cue: p,
      }) as ArcVoice<Subject, Pose>,
  );
}
