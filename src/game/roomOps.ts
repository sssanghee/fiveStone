/**
 * Firebase 트랜잭션 안에서 쓰는 순수 함수들.
 * 입력을 고친 값을 돌려주거나, 기록하면 안 되면 undefined(트랜잭션 취소)를 돌려준다.
 */
import { AI, GROW_MAX, LV } from './constants';
import { nearEdge } from './rules';
import { alive } from './state';
import type { Game, Level, Move, Room, Rule, XY } from './types';

/** 수 개수가 예상(cnt)과 같을 때만 수를 추가 → 착수와 시간초과가 동시에 일어나도 하나만 반영. 가장자리면 판 확장 */
export function applyMove(g: Game | null, gid: number, cnt: number, mv: Move, key: string, ts: unknown): Game | null | undefined {
  if (!g) return g;
  if (g.id !== gid || Object.keys(g.moves || {}).length !== cnt) return undefined;
  g.moves = g.moves || {};
  g.moves[key] = { ...mv, t: ts as number };
  if (g.grow && !mv.pass && g.size + 4 <= GROW_MAX) {
    const off = g.off || 0, N = g.size;
    const stones = Object.values(g.moves).filter((m) => !m.pass).length;
    if (nearEdge(mv.x! - off, mv.y! - off, N) || stones > N * N * 0.6) {
      g.off = off - 2;
      g.size = N + 4;
    }
  }
  return g;
}

/**
 * 방에 자리 잡기. 원래 있던 사람(대기 중이었거나 진행 중인 판의 참가자)이면 복귀,
 * 아니면 대기 중이고 자리가 있을 때만 입장
 */
export function seatPlayer(r: Room | null, key: string, nick: string, now: number): Room | null | undefined {
  if (!r) return r;
  r.players = r.players || {};
  const mine = r.players[key], inGame = r.status === 'playing' && !!r.game?.order?.includes(key);
  const seat = (t: number) => {
    r.players![key] = { nick, t, on: true };
    if (r.watchers) delete r.watchers[key];
    return r;
  };
  if (mine || inGame) return seat(mine?.t || Date.now());
  for (const k of Object.keys(r.players)) if (!alive(r.players[k], now)) delete r.players[k];
  if (r.status !== 'waiting' || Object.keys(r.players).length + (r.ai ? 1 : 0) >= r.max) return undefined;
  return seat(Date.now());
}

/** 방에서 내 자리(플레이어·관전) 빼기. 남은 플레이어가 없으면 방 삭제(null) */
export function removeMember(r: Room | null, key: string, now: number): Room | null {
  if (!r) return r;
  if (r.watchers) delete r.watchers[key];
  if (r.players) delete r.players[key];
  if (!r.players || !Object.values(r.players).some((p) => alive(p, now))) return null;
  return r;
}

/** 게임 종료: 결과를 last에 남기고 대기 상태로 */
export function finishGame(r: Room | null, gid: number, winners: string[], reason: string, line: XY[] | null): Room | undefined {
  if (!r || r.status !== 'playing' || !r.game || r.game.id !== gid) return undefined;
  const g = r.game;
  r.status = 'waiting';
  r.last = { gid, winners, reason, line, size: g.size, off: g.off || 0, order: g.order, names: g.names, team: !!g.team, moves: g.moves || null };
  r.game = null;
  return r;
}

/** 이번 수에 훈수 요청 (한 판에 한 번) */
export function markHintRequest(g: Game | null, gid: number, cnt: number, key: string, idx: number): Game | null | undefined {
  if (!g) return g;
  if (g.id !== gid || Object.keys(g.moves || {}).length !== cnt || g.hintUsed?.[key]) return undefined;
  g.hintUsed = { ...(g.hintUsed || {}), [key]: true };
  g.hintReq = { i: idx, n: cnt };
  g.hints = null;
  return g;
}

export const aiName = (lv: Level) => 'AI · ' + LV[lv];

/** 새 판. order는 이미 순서가 정해진 플레이어 id 목록 */
export function newGame(r: Pick<Room, 'team' | 'ai' | 'limit' | 'hint' | 'rule' | 'grow'>, order: string[], nickOf: (u: string) => string, started: unknown): Game {
  return {
    id: Date.now(),
    size: order.length === 2 ? 15 : 19,
    off: 0,
    order,
    names: order.map((u) => (u === AI ? aiName(r.ai!) : nickOf(u))),
    team: !!r.team && !r.ai && order.length === 4,
    limit: r.limit || 0,
    hint: !!r.hint,
    ai: r.ai || null,
    rule: (r.rule === 'free' ? 'free' : 'kr') as Rule,
    grow: !!r.grow,
    started: started as number,
  };
}

export function shuffle<T>(a: T[]): T[] {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}
