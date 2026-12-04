/**
 * '초고수' 엔진. 판은 0=나, 1=상대, 2=다른 사람(막힘), -1=빈칸 으로 바꿔서 넘긴다.
 *  1) 바로 이기는 수 → 2) 상대가 바로 이기는 수 막기
 *  3) VCF: 4를 연달아 만들어 상대가 막을 수밖에 없게 몰아 이기는 수순 찾기
 *  4) 상대의 VCF가 있으면 그걸 끊는 수만 후보로
 *  5) 남은 시간 동안 점점 깊게 읽는 탐색(반복 심화 알파베타)
 */
import { cands, type Cand } from './ai';
import { fiveAt, forbid33, solo } from './rules';
import type { Cells, Rule, XY } from './types';

const ME = 0, OPP = 1;
type Ok = (b: Cells, x: number, y: number, c: number) => boolean;
interface Ctx { N: number; exact: boolean; ok: Ok | null; deadline: number }

const near = (b: Cells, N: number, x: number, y: number, r: number, who?: number) => {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const i = x + dx, j = y + dy;
    if ((dx || dy) && i >= 0 && j >= 0 && i < N && j < N) { const v = b[j * N + i]; if (who === undefined ? v !== -1 : v === who) return true; }
  }
  return false;
};

const makesFive = (b: Cells, c: Ctx, x: number, y: number, p: number) => {
  const i = y * c.N + x;
  if (b[i] !== -1) return false;
  b[i] = p;
  const f = !!fiveAt(b, c.N, x, y, solo, c.exact);
  b[i] = -1;
  return f;
};

/** p가 두면 5목이 되는 빈칸들. around를 주면 그 돌이 지나는 줄 위만 봄 */
export function winPoints(b: Cells, c: Ctx, p: number, around?: XY): XY[] {
  const { N } = c, out: XY[] = [];
  if (around) {
    const [x0, y0] = around, seen = new Set<number>();
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) for (let k = -4; k <= 4; k++) {
      const x = x0 + dx * k, y = y0 + dy * k, i = y * N + x;
      if (k && x >= 0 && y >= 0 && x < N && y < N && !seen.has(i) && makesFive(b, c, x, y, p)) { seen.add(i); out.push([x, y]); }
    }
    return out;
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (b[y * N + x] === -1 && near(b, N, x, y, 1, p) && makesFive(b, c, x, y, p)) out.push([x, y]);
  return out;
}

/** me가 4를 연달아 만들어 이기는 수순이 있으면 첫 수 */
export function vcf(b: Cells, c: Ctx, me: number, opp: number, depth: number): XY | null {
  if (depth <= 0 || Date.now() > c.deadline) return null;
  const { N } = c;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    if (b[i] !== -1 || !near(b, N, x, y, 2, me)) continue;
    if (c.ok && !c.ok(b, x, y, me)) continue;
    b[i] = me;
    if (fiveAt(b, N, x, y, solo, c.exact)) { b[i] = -1; return [x, y]; }
    const w = winPoints(b, c, me, [x, y]);
    let found = w.length >= 2; // 열린 4 또는 4-4: 상대가 한 번에 못 막음
    if (w.length === 1) {
      // 상대는 그 자리를 막을 수밖에 없음
      const [wx, wy] = w[0], wi = wy * N + wx;
      b[wi] = opp;
      const counter = !!fiveAt(b, N, wx, wy, solo, c.exact) || winPoints(b, c, opp, [wx, wy]).length > 0;
      if (!counter && vcf(b, c, me, opp, depth - 1)) found = true;
      b[wi] = -1;
    }
    b[i] = -1;
    if (found) return [x, y];
  }
  return null;
}

/** 말단 평가: 내 최선 - 상대 최선 */
function evaluate(b: Cells, c: Ctx, me: number, opp: number) {
  const cs = cands(b, c.N, me, opp, 8, c.ok, c.exact);
  let A = 0, D = 0;
  for (const x of cs) { if (x.a > A) A = x.a; if (x.d > D) D = x.d; }
  return A - D * 0.9;
}

class Timeout extends Error {}

function search(b: Cells, c: Ctx, depth: number, me: number, opp: number, alpha: number, beta: number): number {
  if (Date.now() > c.deadline) throw new Timeout();
  const cs = cands(b, c.N, me, opp, 9, c.ok, c.exact);
  if (!cs.length) return 0;
  if (cs[0].a >= 1e6) return 1e8 + depth; // 바로 이김
  if (depth === 0) return evaluate(b, c, me, opp);
  // 상대가 바로 이길 자리가 있으면 그곳만 막아 봄
  const must = cs.filter((x) => x.d >= 1e6);
  let best = -Infinity;
  for (const x of must.length ? must : cs) {
    b[x.y * c.N + x.x] = me;
    const v = -search(b, c, depth - 1, opp, me, -beta, -alpha);
    b[x.y * c.N + x.x] = -1;
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}

/** 초고수 수. timeMs 안에서 최대한 깊게 읽음 */
export function bestMove(cells: Cells, N: number, rule: Rule, timeMs: number): XY {
  const exact = rule === 'kr';
  const ok: Ok | null = exact ? (b, x, y, p) => !forbid33(b, N, x, y, p, solo) : null;
  const start = Date.now();
  const c: Ctx = { N, exact, ok, deadline: start + timeMs };
  const b = cells.slice();
  if (!b.some((v) => v !== -1)) return [N >> 1, N >> 1];

  // 1) 바로 이김  2) 상대가 바로 이길 자리 막기
  const mine = winPoints(b, c, ME);
  if (mine.length) return mine[0];
  const theirs = winPoints(b, c, OPP).filter(([x, y]) => !ok || ok(b, x, y, ME));
  if (theirs.length) return theirs[0];

  // 3) 내 필승 수순 (시간의 30%까지)
  const v = vcf(b, { ...c, deadline: start + timeMs * 0.3 }, ME, OPP, 12);
  if (v) return v;

  // 4) 상대 필승 수순이 있으면 그걸 끊는 수만 후보로
  let pool: Cand[] = cands(b, N, ME, OPP, 12, ok, exact);
  const ov = vcf(b, { ...c, deadline: start + timeMs * 0.5 }, OPP, ME, 10);
  if (ov) {
    if (!pool.some((p) => p.x === ov[0] && p.y === ov[1]) && (!ok || ok(b, ov[0], ov[1], ME))) pool.unshift({ x: ov[0], y: ov[1], a: 0, d: 0, s: 0 });
    const safe = pool.filter((p) => {
      b[p.y * N + p.x] = ME;
      const r = !vcf(b, { ...c, deadline: start + timeMs * 0.7 }, OPP, ME, 8);
      b[p.y * N + p.x] = -1;
      return r;
    });
    if (safe.length) pool = safe;
  }
  if (pool.length === 1) return [pool[0].x, pool[0].y];

  // 5) 반복 심화: 시간이 남는 만큼 2수, 4수, 6수… 앞을 읽음
  let best: XY = [pool[0].x, pool[0].y];
  for (let depth = 1; depth <= 8; depth++) {
    try {
      let bv = -Infinity, bm = best;
      for (const p of pool) {
        b[p.y * N + p.x] = ME;
        const val = -search(b, c, depth, OPP, ME, -Infinity, Infinity);
        b[p.y * N + p.x] = -1;
        if (val > bv) { bv = val; bm = [p.x, p.y]; }
      }
      best = bm;
      // 다음 깊이에서는 이번 최선 수를 먼저 봄 (가지치기가 잘 되게)
      pool.sort((p, q) => (p.x === bm[0] && p.y === bm[1] ? -1 : q.x === bm[0] && q.y === bm[1] ? 1 : 0));
      if (bv >= 1e8) break; // 이기는 길 찾음
    } catch (e) {
      if (e instanceof Timeout) { b.splice(0, b.length, ...cells); break; }
      throw e;
    }
  }
  return best;
}
