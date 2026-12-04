import { DIRS, forbid33, solo } from './rules';
import type { Cells, Level, Rule } from './types';

export interface Cand {
  x: number;
  y: number;
  /** 내가 두면 얻는 점수 */
  a: number;
  /** 상대가 두면 얻는 점수 (= 막을 가치) */
  d: number;
  s: number;
}

type CandOk = (b: Cells, x: number, y: number, c: number) => boolean;

/** exact(국룰)면 6목 이상은 승리가 아니라서 가치 없음 */
function lineScore(cnt: number, open: number, exact: boolean) {
  if (cnt >= 6 && exact) return 0;
  if (cnt >= 5) return 1e6;
  if (cnt === 4) return open === 2 ? 1e5 : open === 1 ? 1.2e4 : 0;
  if (cnt === 3) return open === 2 ? 6e3 : open === 1 ? 600 : 0;
  if (cnt === 2) return open === 2 ? 250 : open === 1 ? 40 : 0;
  return open === 2 ? 12 : open === 1 ? 3 : 0;
}

/** (x,y)에 c를 놓는다고 가정했을 때 c의 점수 */
function pointScore(b: Cells, N: number, x: number, y: number, c: number, exact: boolean) {
  let t = 0;
  for (const [dx, dy] of DIRS) {
    let cnt = 1, open = 0;
    for (const s of [1, -1]) {
      let i = x + dx * s, j = y + dy * s;
      while (i >= 0 && j >= 0 && i < N && j < N && b[j * N + i] === c) { cnt++; i += dx * s; j += dy * s; }
      if (i >= 0 && j >= 0 && i < N && j < N && b[j * N + i] === -1) open++;
    }
    t += lineScore(cnt, open, exact);
  }
  return t;
}

/** 돌 근처 빈칸을 점수순으로 n개 */
export function cands(b: Cells, N: number, me: number, opp: number, n: number, ok?: CandOk | null, exact = false): Cand[] {
  const out: Cand[] = [];
  let any = false;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (b[y * N + x] !== -1) { any = true; continue; }
    let near = false;
    for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) {
      const i = x + dx, j = y + dy;
      if (i >= 0 && j >= 0 && i < N && j < N && b[j * N + i] !== -1) { near = true; break; }
    }
    if (!near) continue;
    if (ok && !ok(b, x, y, me)) continue;
    const a = pointScore(b, N, x, y, me, exact), d = pointScore(b, N, x, y, opp, exact);
    out.push({ x, y, a, d, s: a + d * 0.9 });
  }
  if (!any) { const m = N >> 1; return [{ x: m, y: m, a: 0, d: 0, s: 0 }]; }
  out.sort((p, q) => q.s - p.s);
  return out.slice(0, n);
}

function negamax(b: Cells, N: number, depth: number, me: number, opp: number, alpha: number, beta: number, ok: CandOk | null, exact: boolean): number {
  const cs = cands(b, N, me, opp, 8, ok, exact);
  if (!cs.length) return 0;
  if (cs[0].a >= 1e6) return 1e7 + depth; // 내가 바로 이김
  if (depth === 0) {
    let A = 0, D = 0;
    for (const c of cs) { if (c.a > A) A = c.a; if (c.d > D) D = c.d; }
    return A - D * 0.8;
  }
  let best = -Infinity;
  for (const c of cs) {
    b[c.y * N + c.x] = me;
    const v = -negamax(b, N, depth - 1, opp, me, -beta, -alpha, ok, exact);
    b[c.y * N + c.x] = -1;
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}

/** me 차례의 AI 수. rule이 'kr'이면 33 자리는 두지 않고, 6목은 승리로 치지 않음 */
export function aiMove(cells: Cells, N: number, me: number, opp: number, level: Level, rule: Rule = 'kr'): Cand {
  const exact = rule === 'kr';
  const ok: CandOk | null = exact ? (b, x, y, c) => !forbid33(b, N, x, y, c, solo) : null;
  const b = cells.slice(), cs = cands(b, N, me, opp, level === 'hard' ? 10 : 6, ok, exact);
  const win = cs.find((c) => c.a >= 1e6);
  if (win) return win;
  if (level === 'easy') return cs[Math.floor(Math.random() * Math.min(cs.length, 3))];
  if (level === 'normal') return cs[0];
  const block = cs.find((c) => c.d >= 1e6);
  if (block) return block;
  let best = cs[0], bv = -Infinity;
  for (const c of cs) {
    b[c.y * N + c.x] = me;
    const v = -negamax(b, N, 2, opp, me, -Infinity, Infinity, ok, exact);
    b[c.y * N + c.x] = -1;
    if (v > bv) { bv = v; best = c; }
  }
  return best;
}

/** 상대가 여럿이면 가장 위협적인 상대(바로 둘 때 점수가 가장 높은)를 고름 */
export function mostThreatening(cells: Cells, N: number, ai: number, opps: number[], exact = false): number {
  let opp = opps[0], best = -1;
  if (opps.length > 1) for (const o of opps) {
    const cs = cands(cells.slice(), N, o, ai, 1, null, exact);
    const v = cs.length ? cs[0].a : 0;
    if (v > best) { best = v; opp = o; }
  }
  return opp;
}
