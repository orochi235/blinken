import { mix } from '@msb235/blits';
import { expect, it } from 'vitest';
import { board, KIT, type Pose, type Subject } from '@/board.js';
import { cueLayers } from '@/layers.js';

it('does not restore a layer that was turned off while it faded', () => {
  const m = mix<Subject, Pose>(KIT);
  m.sync(0);
  const layers = cueLayers(m, board(4, 3, false), { rainbow: true });
  const [voice] = m.voices();
  if (voice === undefined) throw new Error('expected a rainbow voice');
  voice.fade({ over: 400 });
  m.sync(100);
  expect(voice.state).toBe('fading');
  layers.set('rainbow', false);
  voice.rise({ over: 400 });
  m.sync(116);
  expect(m.voices()).toHaveLength(0);
  m.close();
});
