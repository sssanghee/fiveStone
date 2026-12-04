import type { Cells, Side, XY } from './types';

export const DIRS: XY[] = [[1, 0], [0, 1], [1, 1], [1, -1]];
export const solo: Side = (i) => i;
export const teamSide: Side = (i) => i % 2;

/**
 * (x,y)를 지나는 같은 편 돌이 5목이면 그 줄을 돌려줌.
 * exact(국룰)면 정확히 5개만 승리, 6목 이상은 무효. 아니면(자유룰) 6목 이상도 승리
 */
export function fiveAt(cells: Cells, N: number, x: number, y: number, side: Side, exact = false): XY[] | null {
  const me = side(cells[y * N + x]);
  for (const [dx, dy] of DIRS) {
    const line: XY[] = [[x, y]];
    for (const s of [1, -1]) {
      let i = x + dx * s, j = y + dy * s;
      while (i >= 0 && j >= 0 && i < N && j < N && cells[j * N + i] >= 0 && side(cells[j * N + i]) === me) {
        line.push([i, j]);
        i += dx * s;
        j += dy * s;
      }
    }
    if (exact ? line.length === 5 : line.length >= 5) return line;
  }
  return null;
}

/** (x,y)에 이미 놓인 돌 기준으로, (dx,dy) 방향에 '열린 3'이 있는가 */
function openThreeDir(b: Cells, N: number, x: number, y: number, dx: number, dy: number, mine: (v: number) => boolean): boolean {
  // 가운데(5번)가 방금 둔 돌. X=내 돌, .=빈칸, B=막힘(상대 돌·판 밖)
  const L: string[] = [];
  for (let k = -5; k <= 5; k++) {
    const i = x + dx * k, j = y + dy * k;
    L.push(i < 0 || j < 0 || i >= N || j >= N ? 'B' : b[j * N + i] === -1 ? '.' : mine(b[j * N + i]) ? 'X' : 'B');
  }
  // j칸에 하나 더 두면 가운데를 포함한 열린 4(.XXXX.)가 되는가 (6목이 되는 모양은 제외)
  const openFour = (A: string[], j: number) => {
    for (let s = 0; s <= 5; s++) {
      if (A[s] !== '.' || A[s + 5] !== '.') continue;
      if (!(s + 1 <= 5 && 5 <= s + 4 && s + 1 <= j && j <= s + 4)) continue;
      let ok = true;
      for (let t = s + 1; t <= s + 4; t++) if (A[t] !== 'X') { ok = false; break; }
      if (ok && (s === 0 || A[s - 1] !== 'X') && (s + 6 > 10 || A[s + 6] !== 'X')) return true;
    }
    return false;
  };
  // 이미 4(한 수만 더 두면 정확히 5)인 줄은 3이 아님
  for (let j = 1; j <= 9; j++) {
    if (L[j] !== '.') continue;
    const A = L.slice(); A[j] = 'X';
    let c = 1;
    for (let t = 6; t <= 10 && A[t] === 'X'; t++) c++;
    for (let t = 4; t >= 0 && A[t] === 'X'; t--) c++;
    if (c === 5) return false;
  }
  for (let j = 1; j <= 9; j++) {
    if (L[j] !== '.') continue;
    const A = L.slice(); A[j] = 'X';
    if (openFour(A, j)) return true;
  }
  return false;
}

/**
 * 국룰 33 금지: c번 플레이어가 (x,y)에 두면 열린 3이 두 방향 이상 동시에 생기는가.
 * 정확히 5목이 되는 수는 허용 (6목은 5목이 아니므로 33이면 금지). b는 잠깐 바꿨다가 되돌린다.
 */
export function forbid33(b: Cells, N: number, x: number, y: number, c: number, side: Side): boolean {
  if (b[y * N + x] !== -1) return false;
  const me = side(c), mine = (v: number) => v >= 0 && side(v) === me;
  b[y * N + x] = c;
  let n = 0;
  if (!fiveAt(b, N, x, y, side, true)) for (const [dx, dy] of DIRS) if (openThreeDir(b, N, x, y, dx, dy, mine)) n++;
  b[y * N + x] = -1;
  return n >= 2;
}

/** 지금 c번 플레이어가 둘 수 없는(33) 자리 목록 */
export function bannedPoints(cells: Cells, N: number, c: number, side: Side): XY[] {
  const b = cells.slice(), out: XY[] = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (b[y * N + x] === -1 && forbid33(b, N, x, y, c, side)) out.push([x, y]);
  return out;
}

/** 가장자리 2줄 안에 두면 판을 넓힘 */
export const nearEdge = (x: number, y: number, N: number) => x <= 1 || y <= 1 || x >= N - 2 || y >= N - 2;

/** 판을 사방으로 2줄씩 넓힌 새 칸 배열 */
export function growCells(cells: Cells, N: number): Cells {
  const M = N + 4, c = new Array(M * M).fill(-1);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) c[(y + 2) * M + x + 2] = cells[y * N + x];
  return c;
}
