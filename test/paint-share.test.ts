import { describe, expect, it } from 'vitest';
import { decode, encode, fromJson, toJson } from '../lab/paint/share.js';

describe('paint links and files', () => {
  const linked = {
    layout: { cols: 30, rows: 11, grid: 'triangles' as const },
    picture: {
      '2,3': { hex: 0xb2e81b, level: 1 },
      '3,3': { hex: 0xb2e81b, level: 1 },
      '-1,4': { hex: 0xff0000, level: 0.5 },
    },
    stamps: [
      { id: 't1', text: 'HI', face: 'standard' as const, x: 1, y: 2, hex: 0xffffff, level: 1 },
    ],
  };

  it('round trips a board, its dots and its text through a link', () => {
    expect(decode(`#${encode(linked)}`)).toEqual(linked);
  });

  it('opens a link copied before links named their version', () => {
    const old =
      'eyJibGlua2VuIjoicGljdHVyZSIsImNvbHMiOjMwLCJyb3dzIjoxMSwiZ3JpZCI6InRyaWFuZ2xlcyIsImRvdHMiOltbMTE3MjQ4MjcsMSwiMiwzIDMsMyJdLFsxNjcxMTY4MCwwLjUsIi0xLDQiXV0sInN0YW1wcyI6W3siaWQiOiJ0MSIsInRleHQiOiJISSIsImZhY2UiOiJzdGFuZGFyZCIsIngiOjEsInkiOjIsImhleCI6MTY3NzcyMTUsImxldmVsIjoxfV19';
    expect(decode(`#${old}`)).toEqual(linked);
  });

  it('names its version in a link, and refuses one from a later version', () => {
    const link = encode(linked);
    expect(link).toMatch(/^1\./);
    expect(decode(link.replace(/^1\./, '2.'))).toBeNull();
  });

  it('round trips through a saved file', () => {
    expect(fromJson(toJson(linked))).toEqual(linked);
  });

  it('reads no picture from an empty hash, a composition or garbage', () => {
    expect(decode('')).toBeNull();
    expect(decode('#not base64!')).toBeNull();
    expect(decode(`#${btoa('{"blinken":"composition"}')}`)).toBeNull();
    expect(fromJson('{"blinken":"composition"}')).toBeNull();
    expect(fromJson('not json')).toBeNull();
  });

  it('skips dots it cannot read and falls back to the square grid', () => {
    const json = JSON.stringify({
      blinken: 'picture',
      cols: 10,
      rows: 8,
      grid: 'nonsense',
      dots: [[255, 1, '1,1 x,y'], [-4, 1, '2,2'], 'junk'],
    });
    expect(decode(btoa(json))).toEqual({
      layout: { cols: 10, rows: 8, grid: 'square' },
      picture: { '1,1': { hex: 255, level: 1 } },
      stamps: [],
    });
  });
});
