import { describe, expect, it } from 'vitest';
import { aiMove } from './ai';
import { fiveAt, forbid33, growCells, solo, teamSide } from './rules';
import type { Cells } from './types';

const N = 15;
const board = (list: [number, number, number][]): Cells => {
  const c = new Array(N * N).fill(-1);
  for (const [x, y, p] of list) c[y * N + x] = p;
  return c;
};

describe('fiveAt', () => {
  it('5목을 찾음', () => {
    const c = board([[3, 7, 0], [4, 7, 0], [5, 7, 0], [6, 7, 0], [7, 7, 0]]);
    expect(fiveAt(c, N, 7, 7, solo)).toHaveLength(5);
  });
  it('6목: 자유룰은 승리, 국룰은 무효', () => {
    const c = board([[2, 7, 0], [3, 7, 0], [4, 7, 0], [5, 7, 0], [6, 7, 0], [7, 7, 0]]);
    expect(fiveAt(c, N, 4, 7, solo)).toHaveLength(6);
    expect(fiveAt(c, N, 4, 7, solo, true)).toBeNull();
  });
  it('국룰: 한 방향이 6목이어도 다른 방향이 정확히 5목이면 승리', () => {
    const c = board([[2, 7, 0], [3, 7, 0], [4, 7, 0], [5, 7, 0], [6, 7, 0], [7, 7, 0], [4, 3, 0], [4, 4, 0], [4, 5, 0], [4, 6, 0]]);
    expect(fiveAt(c, N, 4, 7, solo, true)).toHaveLength(5);
  });
  it('4목은 아님', () => {
    const c = board([[4, 7, 0], [5, 7, 0], [6, 7, 0], [7, 7, 0]]);
    expect(fiveAt(c, N, 7, 7, solo)).toBeNull();
  });
  it('팀전: 같은 팀 돌끼리 이어도 5목', () => {
    const c = board([[3, 7, 0], [4, 7, 2], [5, 7, 0], [6, 7, 2], [7, 7, 0]]);
    expect(fiveAt(c, N, 7, 7, teamSide)).toHaveLength(5);
    expect(fiveAt(c, N, 7, 7, solo)).toBeNull();
  });
});

describe('forbid33 (국룰 33 금지)', () => {
  const cases: [string, [number, number, number][], boolean][] = [
    ['기본 33 (가로 ++, 세로 ++)', [[5, 7, 0], [6, 7, 0], [7, 5, 0], [7, 6, 0]], true],
    ['한쪽 막힌 3 + 열린 3 → 허용', [[4, 7, 1], [5, 7, 0], [6, 7, 0], [7, 5, 0], [7, 6, 0]], false],
    ['띈 33 (X.X 모양)', [[4, 7, 0], [6, 7, 0], [7, 4, 0], [7, 6, 0]], true],
    ['대각선 + 가로 33', [[5, 5, 0], [6, 6, 0], [5, 7, 0], [6, 7, 0]], true],
    ['4-3은 허용', [[4, 7, 0], [5, 7, 0], [6, 7, 0], [7, 5, 0], [7, 6, 0]], false],
    ['열린 3 하나뿐 → 허용', [[5, 7, 0], [6, 7, 0]], false],
    ['5목 완성은 33이어도 허용', [[3, 7, 0], [4, 7, 0], [5, 7, 0], [6, 7, 0], [7, 5, 0], [7, 6, 0], [8, 8, 0], [9, 9, 0]], false],
    ['다른 색 돌은 내 3으로 안 침', [[5, 7, 1], [6, 7, 1], [7, 5, 0], [7, 6, 0]], false],
    ['가장자리에 막힌 3', [[0, 7, 0], [1, 7, 0], [2, 5, 0], [2, 6, 0]], false],
  ];
  const at: Record<string, [number, number]> = { '가장자리에 막힌 3': [2, 7] };
  for (const [name, stones, expected] of cases) {
    it(name, () => {
      const [x, y] = at[name] || [7, 7];
      const c = board(stones);
      expect(forbid33(c, N, x, y, 0, solo)).toBe(expected);
      expect(c).toEqual(board(stones)); // 판을 되돌려 놓음
    });
  }
  it('팀전: 같은 팀 돌로도 33', () => {
    expect(forbid33(board([[5, 7, 2], [6, 7, 0], [7, 5, 2], [7, 6, 0]]), N, 7, 7, 0, teamSide)).toBe(true);
  });
});

describe('aiMove', () => {
  // AI(1)에게 33 자리 (7,7)이 가장 좋은 수인 판
  const c = board([[5, 7, 1], [6, 7, 1], [7, 5, 1], [7, 6, 1], [2, 2, 0], [12, 12, 0]]);
  for (const lv of ['easy', 'normal', 'hard'] as const) {
    it(`국룰이면 33 자리를 피함 (${lv})`, () => {
      const m = aiMove(c, N, 1, 0, lv, 'kr');
      expect([m.x, m.y]).not.toEqual([7, 7]);
    });
  }
  it('자유룰이면 그 자리에 둠', () => {
    const m = aiMove(c, N, 1, 0, 'normal', 'free');
    expect([m.x, m.y]).toEqual([7, 7]);
  });
  it('바로 이길 수 있으면 이김', () => {
    const w = board([[3, 3, 1], [4, 3, 1], [5, 3, 1], [6, 3, 1], [9, 9, 0], [10, 9, 0], [11, 9, 0]]);
    const m = aiMove(w, N, 1, 0, 'hard');
    expect(fiveAt(Object.assign(w.slice(), { [m.y * N + m.x]: 1 }), N, m.x, m.y, solo)).not.toBeNull();
  });
  it('국룰: 6목이 되는 자리는 승리로 안 보고, 정확히 5목인 자리를 고름', () => {
    // AI(1): 3,4,5,6 과 8 → 7에 두면 6목(무효), 2에 두면 정확히 5목
    const c6 = board([[3, 3, 1], [4, 3, 1], [5, 3, 1], [6, 3, 1], [8, 3, 1], [9, 9, 0], [10, 10, 0]]);
    for (const lv of ['easy', 'normal', 'hard'] as const) {
      const m = aiMove(c6, N, 1, 0, lv, 'kr');
      expect([m.x, m.y]).toEqual([2, 3]);
    }
  });
  it('빈 판이면 가운데', () => {
    const m = aiMove(board([]), N, 0, 1, 'normal');
    expect([m.x, m.y]).toEqual([7, 7]);
  });
});

describe('growCells', () => {
  it('사방으로 2줄씩 넓히고 돌 위치를 옮김', () => {
    const g = growCells(board([[0, 0, 1], [14, 14, 0]]), N);
    const M = N + 4;
    expect(g).toHaveLength(M * M);
    expect(g[2 * M + 2]).toBe(1);
    expect(g[16 * M + 16]).toBe(0);
  });
});
