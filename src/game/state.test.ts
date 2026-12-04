import { describe, expect, it } from 'vitest';
import { AI, GRACE, HINT_BONUS } from './constants';
import { applyMove, finishGame, markHintRequest, removeMember, seatPlayer } from './roomOps';
import { alive, gameState, hostOf, lastBoard, spectators } from './state';
import type { Game, Player, Room } from './types';

const NOW = 1_000_000;
const on = (t: number): Player => ({ nick: 'p' + t, t, on: true });
const game = (extra: Partial<Game> = {}): Game => ({ id: 1, size: 15, order: ['a', 'b'], names: ['A', 'B'], started: NOW - 1000, ...extra });
const players = { a: on(1), b: on(2) };

describe('alive', () => {
  it('끊겨도 유예 시간 안이면 자리 유지', () => {
    expect(alive({ nick: 'x', t: 1, on: false, seen: NOW - GRACE + 1 }, NOW)).toBe(true);
    expect(alive({ nick: 'x', t: 1, on: false, seen: NOW - GRACE - 1 }, NOW)).toBe(false);
  });
});

describe('gameState', () => {
  it('차례는 마지막 수 다음 사람', () => {
    const st = gameState(game({ moves: { k1: { i: 0, x: 7, y: 7 } } }), players, NOW);
    expect(st.turn).toBe(1);
    expect(st.cells[7 * 15 + 7]).toBe(0);
    expect(st.last).toEqual({ x: 7, y: 7, p: 0 });
  });
  it('자리에 없는 사람은 건너뜀', () => {
    const g = game({ order: ['a', 'b', 'c'], names: ['A', 'B', 'C'], moves: { k1: { i: 0, x: 7, y: 7 } } });
    const st = gameState(g, { a: on(1), c: on(3) }, NOW);
    expect(st.turn).toBe(2);
  });
  it('AI는 항상 자리에 있음', () => {
    const st = gameState(game({ order: ['a', AI], moves: { k1: { i: 0, x: 7, y: 7 } } }), { a: on(1) }, NOW);
    expect(st.turn).toBe(1);
  });
  it('차례 넘김(pass)은 돌 없이 차례만 넘어감', () => {
    const st = gameState(game({ moves: { k1: { i: 0, x: 7, y: 7 }, k2: { i: 1, pass: true } } }), players, NOW);
    expect(st.turn).toBe(0);
    expect(st.cells.filter((c) => c >= 0)).toHaveLength(1);
    expect(st.lastMv?.pass).toBe(true);
  });
  it('판이 넓어지면 절대좌표를 판 안 좌표로 바꿈', () => {
    const st = gameState(game({ size: 19, off: -2, moves: { k1: { i: 0, x: 14, y: 0 } } }), players, NOW);
    expect(st.N).toBe(19);
    expect(st.cells[2 * 19 + 16]).toBe(0);
  });
  it('마감 = 마지막 수 시각 + 제한, 훈수 요청하면 +15초', () => {
    const g = game({ limit: 30, moves: { k1: { i: 0, x: 7, y: 7, t: NOW - 5000 } } });
    expect(gameState(g, players, NOW).deadline).toBe(NOW - 5000 + 30_000);
    expect(gameState({ ...g, hintReq: { i: 1, n: 1 } }, players, NOW).deadline).toBe(NOW - 5000 + 30_000 + HINT_BONUS);
  });
  it('시간 기록 없는 수는 처음 본 시각 기준 (예전 버전 호환)', () => {
    const seen: Record<string, number> = {};
    const g = game({ limit: 30, moves: { k1: { i: 0, x: 7, y: 7 } } });
    expect(gameState(g, players, NOW, seen).deadline).toBe(NOW + 30_000);
    expect(gameState(g, players, NOW + 9999, seen).deadline).toBe(NOW + 30_000);
  });
  it('훈수 히트맵은 이번 수에 대한 추천만 셈', () => {
    const g = game({
      moves: { k1: { i: 0, x: 7, y: 7 } },
      hintReq: { i: 1, n: 1 },
      hints: { w1: { x: 8, y: 8, n: 1 }, w2: { x: 8, y: 8, n: 1 }, w3: { x: 6, y: 6, n: 0 }, w4: { x: 7, y: 7, n: 1 } },
    });
    const st = gameState(g, players, NOW);
    expect(st.heat).toEqual([{ x: 8, y: 8, c: 2 }]);
  });
  it('국룰이면 지금 차례인 사람의 33 자리를 표시', () => {
    const moves = { k1: { i: 0, x: 5, y: 7 }, k2: { i: 1, x: 0, y: 0 }, k3: { i: 0, x: 6, y: 7 }, k4: { i: 1, x: 0, y: 14 }, k5: { i: 0, x: 7, y: 5 }, k6: { i: 1, x: 14, y: 0 }, k7: { i: 0, x: 7, y: 6 }, k8: { i: 1, x: 14, y: 14 } };
    expect(gameState(game({ rule: 'kr', moves }), players, NOW).ban).toContainEqual([7, 7]);
    expect(gameState(game({ rule: 'free', moves }), players, NOW).ban).toEqual([]);
  });
});

describe('roomOps', () => {
  it('applyMove: 수 개수가 다르면 취소', () => {
    expect(applyMove(game({ moves: { k1: { i: 0, x: 7, y: 7 } } }), 1, 0, { i: 1, x: 8, y: 8 }, 'k2', 0)).toBeUndefined();
    expect(applyMove(game(), 2, 0, { i: 0, x: 7, y: 7 }, 'k1', 0)).toBeUndefined();
  });
  it('applyMove: 가장자리에 두면 판 확장 (최대 31줄)', () => {
    const g = applyMove(game({ grow: true }), 1, 0, { i: 0, x: 14, y: 7 }, 'k1', 0)!;
    expect([g.size, g.off]).toEqual([19, -2]);
    const big = applyMove(game({ grow: true, size: 31, off: -8 }), 1, 0, { i: 0, x: -8, y: 0 }, 'k1', 0)!;
    expect(big.size).toBe(31);
    const off = applyMove(game({ grow: false }), 1, 0, { i: 0, x: 14, y: 7 }, 'k1', 0)!;
    expect(off.size).toBe(15);
  });
  it('seatPlayer: 자리 수에 AI 포함, 자리 없으면 취소', () => {
    const r: Room = { name: 'r', max: 2, ai: 'easy', status: 'waiting', created: 0, players: { a: on(1) } };
    expect(seatPlayer(structuredClone(r), 'b', 'B', NOW)).toBeUndefined();
    expect(seatPlayer(structuredClone(r), 'a', 'A', NOW)?.players?.a.on).toBe(true);
  });
  it('seatPlayer: 진행 중인 판의 참가자는 복귀, 관전 목록에서 빠짐', () => {
    const r: Room = { name: 'r', max: 2, status: 'playing', created: 0, players: {}, watchers: { a: { nick: 'A', t: 1 } }, game: game() };
    const out = seatPlayer(r, 'a', 'A', NOW)!;
    expect(out.players?.a).toBeTruthy();
    expect(out.watchers?.a).toBeUndefined();
  });
  it('removeMember: 마지막 사람이 나가면 방 삭제', () => {
    const r: Room = { name: 'r', max: 2, status: 'waiting', created: 0, players: { a: on(1) } };
    expect(removeMember(r, 'a', NOW)).toBeNull();
  });
  it('finishGame: 같은 판일 때만 종료', () => {
    const r: Room = { name: 'r', max: 2, status: 'playing', created: 0, players, game: game({ off: -2, size: 19 }) };
    expect(finishGame(structuredClone(r), 99, [], '', null)).toBeUndefined();
    const out = finishGame(r, 1, ['a'], '5목 완성', null)!;
    expect(out.status).toBe('waiting');
    expect(out.game).toBeNull();
    expect(out.last?.off).toBe(-2);
  });
  it('markHintRequest: 한 판에 한 번', () => {
    const g = markHintRequest(game(), 1, 0, 'a', 0)!;
    expect(g.hintReq).toEqual({ i: 0, n: 0 });
    expect(markHintRequest(g, 1, 0, 'a', 0)).toBeUndefined();
  });
});

describe('기타', () => {
  it('hostOf: 자리에 있는 사람 중 먼저 온 사람', () => {
    const r: Room = { name: 'r', max: 4, status: 'waiting', created: 0, players: { a: { nick: 'A', t: 1, on: false, seen: 0 }, b: on(2), c: on(3) } };
    expect(hostOf(r, NOW)).toBe('b');
  });
  it('spectators: 관전자 + 이번 판에 안 낀 사람', () => {
    const r: Room = { name: 'r', max: 4, status: 'playing', created: 0, players: { a: on(1), b: on(2), c: on(3) }, watchers: { w: { nick: 'W', t: 1 } }, game: game() };
    expect(spectators(r, NOW)).toEqual({ w: 'W', c: 'p3' });
  });
  it('lastBoard: 확장된 판의 결과도 제자리에', () => {
    const b = lastBoard({ gid: 1, winners: [], reason: '', line: null, size: 19, off: -2, order: [], names: [], team: false, moves: { k: { i: 1, x: -2, y: -2 } } });
    expect(b.cells[0]).toBe(1);
  });
});
