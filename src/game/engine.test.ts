import { describe, expect, it } from 'vitest';
import { bestMove, vcf } from './engine';
import { fiveAt, forbid33, solo } from './rules';
import type { Cells } from './types';

const N = 15;
const board = (list: [number, number, number][]): Cells => {
  const c = new Array(N * N).fill(-1);
  for (const [x, y, p] of list) c[y * N + x] = p;
  return c;
};
const ctx = (exact = false) => ({ N, exact, ok: null, deadline: Date.now() + 5000 });

describe('초고수 엔진', () => {
  it('빈 판이면 가운데', () => {
    expect(bestMove(board([]), N, 'kr', 300)).toEqual([7, 7]);
  });
  it('바로 이길 수 있으면 이김', () => {
    const c = board([[3, 3, 0], [4, 3, 0], [5, 3, 0], [6, 3, 0], [9, 9, 1], [10, 9, 1], [11, 9, 1], [12, 9, 1]]);
    const [x, y] = bestMove(c, N, 'free', 300);
    c[y * N + x] = 0;
    expect(fiveAt(c, N, x, y, solo)).not.toBeNull();
  });
  it('상대 4를 막음', () => {
    const c = board([[3, 3, 1], [4, 3, 1], [5, 3, 1], [6, 3, 1], [2, 3, 0], [9, 9, 0]]);
    expect(bestMove(c, N, 'free', 300)).toEqual([7, 3]);
  });
  it('상대 열린 3을 그냥 두지 않음', () => {
    const c = board([[5, 7, 1], [6, 7, 1], [7, 7, 1], [6, 6, 0]]);
    const [x, y] = bestMove(c, N, 'free', 500);
    expect(y).toBe(7);
    expect([4, 8, 3, 9]).toContain(x);
  });
  it('VCF(4를 연달아 만들어 이기는 수순)를 찾음', () => {
    // 가로 3,4,5 (한쪽 막힘) + 세로 6,7,8 (한쪽 막힘): (6,3)이 4-4가 되는 자리를 4로 몰아서 만듦
    const c = board([
      [3, 3, 0], [4, 3, 0], [5, 3, 0], [2, 3, 1],
      [7, 4, 0], [7, 5, 0], [7, 6, 0], [7, 8, 1],
      [12, 12, 1], [13, 12, 1],
    ]);
    const m = vcf(c, ctx(), 0, 1, 10);
    expect(m).not.toBeNull();
    expect(c).toEqual(board([
      [3, 3, 0], [4, 3, 0], [5, 3, 0], [2, 3, 1],
      [7, 4, 0], [7, 5, 0], [7, 6, 0], [7, 8, 1],
      [12, 12, 1], [13, 12, 1],
    ])); // 판을 되돌려 놓음
  });
  it('국룰: 6목 자리 대신 정확히 5목 자리', () => {
    const c = board([[3, 3, 0], [4, 3, 0], [5, 3, 0], [6, 3, 0], [8, 3, 0], [9, 9, 1], [10, 10, 1]]);
    expect(bestMove(c, N, 'kr', 300)).toEqual([2, 3]);
  });
  it('국룰: 33 자리에는 두지 않음', () => {
    const c = board([[5, 7, 0], [6, 7, 0], [7, 5, 0], [7, 6, 0], [2, 2, 1], [12, 12, 1]]);
    const [x, y] = bestMove(c, N, 'kr', 500);
    expect(forbid33(c, N, x, y, 0, solo)).toBe(false);
    expect([x, y]).not.toEqual([7, 7]);
  });
});
