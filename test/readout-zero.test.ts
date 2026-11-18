import { describe, expect, it } from 'vitest';
import { lightsWithZero } from '@/readout/type.js';
import { TYPES } from '@/readout/types/index.js';

describe('how a readout draws its zero', () => {
  it("draws the type's own zero unless asked for another it can draw", () => {
    const { matrix } = TYPES;
    const own = matrix.spell?.lights('0');
    expect(lightsWithZero(matrix, '0', undefined)).toEqual(own);
    expect(lightsWithZero(matrix, '0', 'slashed')).toEqual(own);
    // The slash's middle dot is lit in the matrix's own zero and dark in a plain one.
    expect(own?.has('2,3')).toBe(true);
    expect(lightsWithZero(matrix, '0', 'plain').has('2,3')).toBe(false);
    expect(lightsWithZero(matrix, '0', 'dotted').has('2,3')).toBe(true);
    expect(lightsWithZero(matrix, '0', 'dotted').has('3,2')).toBe(false);
  });

  it('leaves other characters alone', () => {
    const { matrix } = TYPES;
    expect(lightsWithZero(matrix, '8', 'plain')).toEqual(matrix.spell?.lights('8'));
  });

  it("drops a starburst's diagonals for a plain zero", () => {
    for (const type of [TYPES.fourteen, TYPES.sixteen, TYPES.twentytwo]) {
      const plain = lightsWithZero(type, '0', 'plain');
      expect(plain.has('j') || plain.has('k')).toBe(false);
      expect(type.spell?.lights('0').has('j')).toBe(true);
    }
  });

  it("keeps a zero's point, and draws its own where the type has no other", () => {
    const { fourteen, seven } = TYPES;
    expect(lightsWithZero(fourteen, '0.', 'plain').has('dp')).toBe(true);
    expect(lightsWithZero(seven, '0', 'plain')).toEqual(seven.spell?.lights('0'));
  });
});
