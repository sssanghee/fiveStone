import { AI, GRACE, HINT_BONUS } from './constants';
import { bannedPoints, solo, teamSide } from './rules';
import type { Cells, Game, LastGame, Move, Player, Room, Rule, Side, XY } from './types';

/** 접속 중이거나, 끊긴 지 GRACE 안 지난 플레이어는 '자리에 있는' 것으로 본다 */
export const alive = (p: Player | undefined | null, now: number) => !!p && (p.on !== false || now - (p.seen || 0) < GRACE);

export const aliveIds = (r: Room | null | undefined, now: number) =>
  Object.entries(r?.players || {}).filter(([, p]) => alive(p, now)).map(([u]) => u);

/** 차지된 자리 수 (AI도 한 자리) */
export const seats = (r: Room, now: number) => aliveIds(r, now).length + (r.ai ? 1 : 0);

/** 방장 = 자리에 있는 사람 중 가장 먼저 들어온 사람 */
export function hostOf(r: Room, now: number): string | null {
  const p = Object.entries(r.players || {}).filter(([, v]) => alive(v, now)).sort((a, b) => a[1].t - b[1].t);
  return p.length ? p[0][0] : null;
}

/** 관전자 = 관전 모드인 사람 + 방에 있지만 이번 판에 안 낀 사람 (uid → 닉네임) */
export function spectators(r: Room, now: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [u, w] of Object.entries(r.watchers || {})) out[u] = w.nick;
  const order = r.game?.order || [];
  for (const [u, p] of Object.entries(r.players || {})) if (alive(p, now) && !order.includes(u)) out[u] = p.nick;
  return out;
}

export const sortedMoves = (moves: Record<string, Move> | null | undefined) =>
  Object.entries(moves || {}).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, m]) => m);

export interface Last { x: number; y: number; p: number }

export interface GameView {
  N: number;
  off: number;
  cells: Cells;
  /** 판 안 좌표로 바꾼 수 */
  moves: Move[];
  lastMv: Move | null;
  last: Last | null;
  /** 지금 차례인 플레이어 순번 (-1이면 아무도 없음) */
  turn: number;
  present: boolean[];
  away: boolean[];
  side: Side;
  /** 이번 수 마감 시각(서버 시각). 시간제한 없으면 0 */
  deadline: number;
  req: { i: number; n: number } | null;
  votes: { x: number; y: number }[];
  heat: { x: number; y: number; c: number }[];
  rule: Rule;
  /** 지금 차례인 사람의 33 금지 자리 */
  ban: XY[];
}

/**
 * 저장된 게임 데이터 → 화면/판정에 필요한 상태.
 * seen: 시간 기록이 없는 수(이전 버전)를 처음 본 시각을 기억하는 곳 (마감 계산용)
 */
export function gameState(g: Game, players: Record<string, Player> | undefined, now: number, seen: Record<string, number> = {}): GameView {
  // 수는 절대좌표로 저장되고, 판이 넓어지면 off가 줄어듦 → 판 안 좌표로 바꿈
  const N = g.size, off = g.off || 0;
  const moves = sortedMoves(g.moves).map((m) => (m.pass ? m : { ...m, x: m.x! - off, y: m.y! - off }));
  const cells: Cells = new Array(N * N).fill(-1);
  for (const m of moves) if (!m.pass) cells[m.y! * N + m.x!] = m.i;

  const n = g.order.length;
  const present = g.order.map((u) => u === AI || alive(players?.[u], now));
  const away = g.order.map((u) => players?.[u]?.on === false);
  const lastMv = moves.length ? moves[moves.length - 1] : null;
  const stones = moves.filter((m) => !m.pass), lastStone = stones.length ? stones[stones.length - 1] : null;

  let turn = -1;
  const start = lastMv ? (lastMv.i + 1) % n : 0;
  for (let k = 0; k < n; k++) { const i = (start + k) % n; if (present[i]) { turn = i; break; } }
  const side = g.team ? teamSide : solo;

  const num = (v: unknown): v is number => typeof v === 'number' && isFinite(v);
  const sk = g.id + ':' + moves.length;
  if (!seen[sk]) seen[sk] = now;
  const base = lastMv ? (num(lastMv.t) ? lastMv.t : seen[sk]) : num(g.started) ? g.started : seen[sk];

  // 훈수: 이번 수(수 개수가 같을 때)에 걸린 요청만 유효
  const req = g.hintReq && g.hintReq.n === moves.length && g.hintReq.i === turn ? g.hintReq : null;
  const votes = req
    ? Object.values(g.hints || {})
        .filter((v) => v && v.n === moves.length)
        .map((v) => ({ x: v.x - off, y: v.y - off }))
        .filter((v) => v.x >= 0 && v.y >= 0 && v.x < N && v.y < N && cells[v.y * N + v.x] === -1)
    : [];
  const hm: Record<number, number> = {};
  for (const v of votes) { const k = v.y * N + v.x; hm[k] = (hm[k] || 0) + 1; }
  const heat = Object.entries(hm).map(([k, c]) => ({ x: +k % N, y: Math.floor(+k / N), c }));

  const deadline = g.limit ? base + g.limit * 1000 + (req ? HINT_BONUS : 0) : 0;
  const rule: Rule = g.rule || 'free';
  const ban = rule === 'kr' && turn >= 0 && moves.length >= 4 ? bannedPoints(cells, N, turn, side) : [];

  return {
    N, off, cells, moves, lastMv,
    last: lastStone ? { x: lastStone.x!, y: lastStone.y!, p: lastStone.i } : null,
    turn, present, away, side, deadline, req, votes, heat, rule, ban,
  };
}

/** 끝난 판을 다시 그리기 위한 칸 배열 */
export function lastBoard(L: LastGame): { N: number; cells: Cells; last: Last | null } {
  const N = L.size, off = L.off || 0, cells: Cells = new Array(N * N).fill(-1);
  let last: Last | null = null;
  for (const m of sortedMoves(L.moves)) {
    if (m.pass) continue;
    const x = m.x! - off, y = m.y! - off;
    cells[y * N + x] = m.i;
    last = { x, y, p: m.i };
  }
  return { N, cells, last };
}
