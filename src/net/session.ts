/**
 * 앱의 모든 동작(로그인, 방, 접속 유지, 착수, 시간제한, AI, 훈수, 리액션)을 담당.
 * 화면은 store의 상태만 그리고, 사용자 동작은 여기 함수를 부른다.
 */
import {
  get, goOnline, limitToLast, onDisconnect, onValue, orderByChild, query, ref, remove, runTransaction,
  serverTimestamp, set, update, type Unsubscribe,
} from 'firebase/database';
import { beep, playSfx, wakeAudio } from '../audio/sfx';
import { aiMove, mostThreatening } from '../game/ai';
import { AI, GROW_MAX, LV, POINT, REACTS } from '../game/constants';
import { applyMove, finishGame, markHintRequest, newGame, removeMember, seatPlayer, shuffle, aiName } from '../game/roomOps';
import { fiveAt, forbid33, growCells, nearEdge, solo } from '../game/rules';
import { alive, aliveIds, gameState, hostOf, type GameView } from '../game/state';
import type { Game, Level, Mode, Move, Player, Room, UserRec, XY } from '../game/types';
import { getState, setState, type OfflineAi, type Tab } from '../store';
import { bestMove } from '../game/engine';
import { cfgOk, db, newKey, now } from './firebase';
import { ls } from './storage';

const R = (p: string) => ref(db!, p);
const me = () => getState().user!;

// 화면에 안 보이는 진행 상태
let roomsUnsub: Unsubscribe | null = null, roomUnsub: Unsubscribe | null = null;
let connected = false, healAt = 0, aiKey: string | null = null, placing = false, passing = false, beepKey = '';
let seenR: { room: string; k: Record<string, string | undefined> } | null = null, lastRx = 0;
let hintInit: string | null = null, hintSeen: string | null = null;
let flashT: ReturnType<typeof setTimeout> | undefined, bubbleId = 0;
const seenMv: Record<string, number> = {};
// 숨은 초고수
let ninjaKey: string | null = null, ninjaTaps: { u: string; t: number }[] = [], ninjaN = 0;
const NINJA_WAIT = [3000, 5000, 7000, 9000]; // 사람처럼: 3→5→7→9초 순환
const ninjaGames = new Set<number>();

/** 저장된 게임 → 지금 상태 */
export const gs = (g: Game, players?: Record<string, Player>): GameView => gameState(g, players, now(), seenMv);

/* ================= 알림 ================= */
export function flash(t: string, ms = 1800) {
  setState({ msg: t });
  clearTimeout(flashT);
  flashT = setTimeout(() => setState({ msg: '' }), ms);
}
function showBubble(emoji: string, text: string, cls: string) {
  const b = { id: ++bubbleId, emoji, text, cls };
  setState((s) => ({ bubbles: [...s.bubbles, b] }));
  setTimeout(() => setState((s) => ({ bubbles: s.bubbles.filter((x) => x.id !== b.id) })), 2700);
}
const sfx = (i: number) => { if (!getState().muted) playSfx(i); };

/* ================= 로그인 ================= */
const keyOf = (n: string) => encodeURIComponent(n).replace(/\./g, '%2E');
async function sha(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function login(nick: string, pin: string) {
  nick = nick.trim(); pin = pin.trim();
  if (nick.length < 2) return setState({ msg: '닉네임은 2글자 이상이에요' });
  if (!/^\d{4}$/.test(pin)) return setState({ msg: 'PIN은 숫자 4자리예요' });
  setState({ busy: true, msg: '' });
  try {
    const key = keyOf(nick), h = await sha(key + ':' + pin), uref = R('users/' + key);
    const snap = await get(uref);
    if (!snap.exists()) await set(uref, { nick, pin: h, score: 0, wins: 0, games: 0, created: Date.now() });
    else if (snap.val().pin !== h) return setState({ busy: false, msg: 'PIN이 맞지 않아요' });
    const user = { key, nick };
    ls.set('om_user', JSON.stringify(user)); ls.set('om_last', nick);
    setState({ user, busy: false, view: 'lobby', tab: 'rooms' });
    void resumeRoom();
  } catch (err) {
    setState({ busy: false, msg: '오류: ' + (err as Error).message });
  }
}

export function logout() {
  ls.del('om_user'); ls.del('om_room');
  unwatchRooms();
  setState({ user: null, view: 'login' });
}

export function setTab(tab: Tab) { ls.set('om_tab', tab); setState({ tab }); }
export function toggleMute() {
  const muted = !getState().muted;
  ls.set('om_mute', muted ? '1' : '0');
  setState({ muted });
  if (!muted) playSfx(3);
}

/* ================= 로비 ================= */
export function watchRooms() {
  if (roomsUnsub || !db) return;
  roomsUnsub = onValue(R('rooms'), (s) => {
    const rooms: Record<string, Room> = s.val() || {};
    setState({ rooms });
    // 아무도 없는 지 1분 넘은 방 정리
    for (const [id, r] of Object.entries(rooms)) if (!aliveIds(r, now()).length && now() - (r.created || 0) > 60_000) void remove(R('rooms/' + id));
  });
}
export function unwatchRooms() { roomsUnsub?.(); roomsUnsub = null; }

export async function loadRank() {
  setState({ rank: null });
  try {
    const s = await get(query(R('users'), orderByChild('score'), limitToLast(30)));
    const a: UserRec[] = [];
    s.forEach((c) => { a.push(c.val()); });
    a.sort((p, q) => (q.score || 0) - (p.score || 0) || (q.wins || 0) - (p.wins || 0));
    setState({ rank: a });
  } catch { setState({ rank: [] }); }
}

/* ================= 방 들어가고 나가기 ================= */
export async function createRoom(name: string, max: number, limit: number) {
  const u = me(), key = newKey();
  ls.set('om_limit', limit);
  await set(R('rooms/' + key), {
    name: (name.trim() || u.nick + '의 방').slice(0, 16), max, limit, team: false, rule: 'kr', grow: false,
    status: 'waiting', created: Date.now(), players: { [u.key]: { nick: u.nick, t: Date.now(), on: true } },
  } satisfies Room);
  enterRoom(key, 'play');
}

/** AI 대전 = AI가 한 자리를 차지한 방. 만들자마자 바로 시작 */
export async function createAiRoom(humanFirst: boolean, pub: boolean) {
  const u = me(), lv = (ls.get('om_lv') || 'normal') as Level, key = newKey();
  ls.set('om_aipub', pub ? '1' : '0');
  const opts = { ai: lv, hint: true, rule: 'kr' as const, grow: true, limit: 0, team: false };
  const order = humanFirst ? [u.key, AI] : [AI, u.key];
  await set(R('rooms/' + key), {
    name: u.nick + ' vs AI', max: 2, priv: !pub, status: 'playing', created: Date.now(), ...opts,
    players: { [u.key]: { nick: u.nick, t: Date.now(), on: true } },
    game: newGame(opts, order, () => u.nick, serverTimestamp()),
  });
  enterRoom(key, 'play');
}

export async function joinRoom(id: string, quiet = false) {
  const u = me();
  const res = await runTransaction(R('rooms/' + id), (r: Room | null) => seatPlayer(r, u.key, u.nick, now())).catch(() => null);
  const v: Room | null = res?.snapshot.val() ?? null;
  const s = getState();
  if (res?.committed && v?.players?.[u.key]) {
    if (s.roomId !== id || s.mode !== 'play') enterRoom(id, 'play');
  } else if (v) {
    // 방은 있는데 자리가 없음 → 관전으로
    if (s.roomId === id && s.mode === 'watch') return flash('자리가 없어요');
    enterRoom(id, 'watch');
    flash(v.status === 'playing' ? '게임 중이라 관전으로 들어왔어요' : '자리가 꽉 차서 관전으로 들어왔어요', 3000);
  } else if (quiet) { ls.del('om_room'); ls.del('om_mode'); }
  else flash('없어진 방이에요', 2500);
}

const myPath = () => { const s = getState(); return `rooms/${s.roomId}/${s.mode === 'watch' ? 'watchers' : 'players'}/${s.user!.key}`; };
const armPlayer = (path: string) => onDisconnect(R(path)).update({ on: false, seen: serverTimestamp() });

/**
 * 내 자리를 '접속 중'으로 표시하고, 끊기면 어떻게 할지 서버에 예약
 * - 플레이어: 지우지 않고 '끊김'으로만 표시 → 유예 시간 안에 돌아오면 그대로 이어서
 * - 관전자: 그냥 지움
 */
function markPresent() {
  const s = getState();
  if (!s.roomId || !s.user) return;
  const path = myPath(), r = R(path);
  if (s.mode === 'watch') {
    void onDisconnect(r).remove();
    void set(r, { nick: s.user.nick, t: now() });
    return;
  }
  const mine = s.room?.players?.[s.user.key];
  void armPlayer(path);
  void update(r, { nick: s.user.nick, t: mine?.t || Date.now(), on: true, seen: null });
}

export function enterRoom(id: string, mode: Mode) {
  const s = getState();
  roomUnsub?.();
  if (s.roomId && (s.roomId !== id || s.mode !== mode)) void onDisconnect(R(myPath())).cancel();
  unwatchRooms();
  seenR = null; hintInit = null; hintSeen = null; aiKey = null;
  ls.set('om_room', id); ls.set('om_mode', mode);
  setState({ roomId: id, mode, view: 'room', room: null, sel: null });
  if (mode === 'watch') markPresent();
  else void armPlayer(myPath());
  roomUnsub = onValue(R('rooms/' + id), (snap) => {
    const room: Room | null = snap.val();
    if (!room) { void leaveRoom(true); return; }
    setState({ room });
    onRoom();
  });
}

export async function leaveRoom(gone = false) {
  const s = getState(), id = s.roomId, path = id ? myPath() : null, mode = s.mode;
  roomUnsub?.(); roomUnsub = null;
  ls.del('om_room'); ls.del('om_mode');
  setState({ roomId: null });
  if (id && path && !gone) {
    void onDisconnect(R(path)).cancel();
    if (mode === 'watch') await remove(R(path)).catch(() => {});
    else await runTransaction(R('rooms/' + id), (r: Room | null) => removeMember(r, s.user!.key, now())).catch(() => {});
  }
  setState({ room: null, view: 'lobby', tab: 'rooms', rooms: null });
}

/** 이전 방에 남은 내 자리 정리 (다른 방 초대 링크로 들어온 경우) */
const dropFrom = (id: string) => runTransaction(R('rooms/' + id), (r: Room | null) => removeMember(r, me().key, now())).catch(() => {});

/** 로그인 상태에서 들어가야 할 방(초대 링크 > 하던 방)으로 이동 */
export async function resumeRoom() {
  const inv = ls.get('om_invite'), cur = ls.get('om_room');
  ls.del('om_invite');
  if (inv) {
    if (cur && cur !== inv) { await dropFrom(cur); ls.del('om_room'); }
    return joinRoom(inv);
  }
  if (cur) return ls.get('om_mode') === 'watch' ? enterRoom(cur, 'watch') : joinRoom(cur, true);
}

/* ================= 방 데이터가 바뀔 때마다 ================= */
function onRoom() {
  const { room: r, user, mode } = getState();
  if (!r || !user) return;
  handleReacts(r);
  handleHintReq(r);
  driveAi();
  driveNinja();
  // 관전 중인 판 기억 (끝나면 결과 화면을 보여주려고)
  if (r.status === 'playing' && r.game && !r.game.order.includes(user.key) && getState().watchedGid !== r.game.id) setState({ watchedGid: r.game.id });
  // 자가 복구: 접속 중인데 내 자리가 없거나 '끊김'으로 돼 있으면 다시 표시
  // (예전 연결의 끊김 처리가 늦게 실행되거나, 같은 계정의 다른 탭이 닫힌 경우)
  if (connected && Date.now() - healAt > 3000) {
    const rec = mode === 'watch' ? r.watchers?.[user.key] : r.players?.[user.key];
    if (!rec || (rec as Player).on === false) { healAt = Date.now(); markPresent(); }
  }
  // 게임 중 상대가 모두 나가면 남은 쪽 승리 (방장이 처리)
  if (r.status === 'playing' && r.game && hostOf(r, now()) === user.key) {
    const st = gs(r.game, r.players);
    const sides = new Set(st.present.map((p, i) => (p ? st.side(i) : null)).filter((v) => v !== null));
    if (sides.size < 2) void endGame(r.game.id, r.game.order.filter((_, i) => st.present[i]), '상대가 나가서');
  }
}

/* ================= 대기방 설정 ================= */
export function setRoomOpt(key: 'team' | 'hint' | 'rule' | 'grow' | 'priv' | 'limit', value: unknown) {
  void set(R(`rooms/${getState().roomId}/${key}`), value);
}
export function setAiSeat(lv: Level | null) {
  const id = getState().roomId;
  if (lv) void update(R('rooms/' + id), { ai: lv, grow: true });
  else void remove(R(`rooms/${id}/ai`));
}

export async function startGame() {
  const r = getState().room!;
  const uids = Object.entries(r.players || {}).filter(([, p]) => alive(p, now())).sort((a, b) => a[1].t - b[1].t).map(([u]) => u);
  if (r.ai) uids.push(AI);
  if (uids.length < 2) return;
  await update(R('rooms/' + getState().roomId), { status: 'playing', game: newGame(r, shuffle(uids), (u) => r.players![u].nick, serverTimestamp()) });
}

/* ================= 착수 ================= */
/** 판 칸을 눌렀을 때: 한 번 누르면 미리보기, 같은 칸을 또 누르면 둠 */
export function tapCell(x: number, y: number) {
  const { room, user, sel } = getState();
  if (!room?.game) return;
  const g = room.game, st = gs(g, room.players), myIdx = g.order.indexOf(user!.key);
  if (st.turn !== myIdx || st.cells[y * st.N + x] !== -1) return;
  if (st.ban.some(([bx, by]) => bx === x && by === y)) { setState({ sel: null }); return flash('🚫 33은 둘 수 없어요'); }
  if (sel && sel.N === st.N && sel.x === x && sel.y === y) return void placeStone(x, y);
  setState({ sel: { x, y, N: st.N } });
}

export function placeSelected() {
  const { sel, room } = getState();
  if (sel && room?.game && sel.N === room.game.size) void placeStone(sel.x, sel.y);
}

async function placeStone(x: number, y: number) {
  const { room, user } = getState();
  const g = room!.game!, st = gs(g, room!.players), myIdx = g.order.indexOf(user!.key);
  if (placing || st.turn !== myIdx || st.cells[y * st.N + x] !== -1) return;
  if (st.rule === 'kr' && forbid33(st.cells.slice(), st.N, x, y, myIdx, st.side)) { setState({ sel: null }); return flash('🚫 33은 둘 수 없어요'); }
  setState({ sel: null });
  placing = true;
  try { await commitMove(g, st, myIdx, x, y); } finally { placing = false; }
}

/** idx번 플레이어의 돌을 기록하고 승부 판정 */
async function commitMove(g: Game, st: GameView, idx: number, x: number, y: number) {
  if (st.rule === 'kr' && forbid33(st.cells.slice(), st.N, x, y, idx, st.side)) return false;
  if (!(await addMove(g.id, st.moves.length, { i: idx, x: x + st.off, y: y + st.off }))) return false;
  const cells = st.cells.slice();
  cells[y * st.N + x] = idx;
  const line = fiveAt(cells, st.N, x, y, st.side, st.rule === 'kr');
  if (line) void endGame(g.id, g.order.filter((_, i) => st.side(i) === st.side(idx)), '5목 완성', line);
  else if (!cells.includes(-1)) void endGame(g.id, [], '판이 가득 참');
  return true;
}

/** 수 추가는 트랜잭션으로: 수 개수가 예상과 같을 때만 기록 */
async function addMove(gid: number, cnt: number, mv: Move) {
  const key = newKey();
  const res = await runTransaction(R(`rooms/${getState().roomId}/game`), (g: Game | null) => applyMove(g, gid, cnt, mv, key, serverTimestamp())).catch(() => null);
  return !!res?.committed;
}

function passTurn(g: Game, st: GameView) {
  if (passing) return;
  passing = true;
  void addMove(g.id, st.moves.length, { i: st.turn, pass: true }).finally(() => { passing = false; });
}

async function endGame(gid: number, winners: string[], reason: string, line: XY[] | null = null) {
  let order: string[] | null = null;
  const res = await runTransaction(R('rooms/' + getState().roomId), (r: Room | null) => {
    order = r?.game?.order ?? null;
    return finishGame(r, gid, winners, reason, line);
  }).catch(() => null);
  const ord = order as string[] | null;
  if (!res?.committed || !ord || ord.includes(AI)) return; // AI가 낀 판은 랭킹에 안 들어감
  const helped = ninjaGames.has(gid) ? me().key : null; // 초고수가 둔 판: 내 승점은 조용히 빼기
  for (const u of ord) {
    void runTransaction(R('users/' + u), (x: UserRec | null) => {
      if (!x) return x;
      x.games = (x.games || 0) + 1;
      if (winners.includes(u) && u !== helped) { x.wins = (x.wins || 0) + 1; x.score = (x.score || 0) + POINT; }
      return x;
    });
  }
  setState({ rank: null });
}

/** AI 차례면 방장 브라우저가 대신 둠 (방장이 자리를 비우면 다음 방장이 이어받음) */
function driveAi() {
  const { view, room: r, user } = getState();
  if (view !== 'room' || !r || r.status !== 'playing' || !r.game || !user || hostOf(r, now()) !== user.key) return;
  const g = r.game, st = gs(g, r.players);
  if (st.turn < 0 || g.order[st.turn] !== AI) return;
  const k = g.id + ':' + st.moves.length;
  if (aiKey === k) return;
  aiKey = k;
  setTimeout(async () => {
    const r2 = getState().room;
    if (!r2?.game || r2.game.id !== g.id) { aiKey = null; return; }
    const s2 = gs(r2.game, r2.players);
    if (s2.moves.length !== st.moves.length || s2.turn !== st.turn) { aiKey = null; return; }
    const ai = s2.turn, opps = g.order.map((_, i) => i).filter((i) => s2.side(i) !== s2.side(ai));
    const mv = aiMove(s2.cells, s2.N, ai, mostThreatening(s2.cells, s2.N, ai, opps, s2.rule === 'kr'), g.ai || 'normal', s2.rule);
    if (!mv || !(await commitMove(r2.game, s2, ai, mv.x, mv.y))) aiKey = null;
  }, 500 + Math.random() * 500);
}

/* ================= 숨은 초고수 ================= */
/** 게임 중 참가자 이름을 5초 안에 모두 2번 이상씩 누르면 켜고 끔. 내 화면에만 표시 */
export function tapPlayer(u: string) {
  const { room } = getState();
  const g = room?.status === 'playing' ? room.game : null;
  if (!g || !g.order.includes(me().key)) return;
  const t = Date.now();
  ninjaTaps = [...ninjaTaps.filter((x) => t - x.t < 5000), { u, t }];
  if (!g.order.every((id) => ninjaTaps.filter((x) => x.u === id).length >= 2)) return;
  ninjaTaps = [];
  ninjaKey = null;
  const on = !getState().ninja;
  setState({ ninja: on });
  showBubble('🥷', on ? '초고수 ON' : '초고수 OFF', 'r3');
}

let worker: Worker | null = null, thinkId = 0;
const waiting = new Map<number, (m: XY) => void>();
/** 화면이 멈추지 않게 웹 워커에서 생각 (안 되면 그냥 여기서) */
function think(cells: number[], N: number, rule: 'kr' | 'free', timeMs: number): Promise<XY> {
  try {
    if (!worker) {
      worker = new Worker(new URL('../game/engine.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent) => { waiting.get(e.data.id)?.(e.data.move); waiting.delete(e.data.id); };
    }
    const id = ++thinkId;
    return new Promise((ok) => { waiting.set(id, ok); worker!.postMessage({ id, cells, N, rule, timeMs }); });
  } catch {
    return Promise.resolve(bestMove(cells, N, rule, timeMs));
  }
}

/** 초고수가 켜져 있고 내 차례면, 사람처럼 잠깐 뜸 들였다가 대신 둠 */
function driveNinja() {
  const { ninja, view, room: r, user } = getState();
  if (!ninja || view !== 'room' || !r || r.status !== 'playing' || !r.game || !user) return;
  const g = r.game, st = gs(g, r.players), myIdx = g.order.indexOf(user.key);
  if (myIdx < 0 || st.turn !== myIdx) return;
  const k = g.id + ':' + st.moves.length;
  if (ninjaKey === k) return;
  ninjaKey = k;
  ninjaGames.add(g.id);
  const start = Date.now();
  const left = g.limit ? st.deadline - now() : Infinity;
  const want = Math.min(NINJA_WAIT[ninjaN++ % NINJA_WAIT.length], left - 1500);
  const opps = g.order.map((_, i) => i).filter((i) => st.side(i) !== st.side(myIdx));
  const opp = mostThreatening(st.cells, st.N, myIdx, opps, st.rule === 'kr');
  // 엔진용 판: 0=나(우리 팀), 1=가장 위협적인 상대, 2=그 밖의 돌
  const b = st.cells.map((v) => (v < 0 ? -1 : st.side(v) === st.side(myIdx) ? 0 : v === opp ? 1 : 2));
  void (async () => {
    try {
      const [x, y] = await think(b, st.N, st.rule, Math.max(300, Math.min(3000, want - 300)));
      await new Promise((ok) => setTimeout(ok, Math.max(0, want - (Date.now() - start))));
      const s = getState(), r2 = s.room;
      if (!s.ninja || !r2?.game || r2.game.id !== g.id) { ninjaKey = null; return; }
      const s2 = gs(r2.game, r2.players);
      if (s2.turn !== myIdx || s2.moves.length !== st.moves.length) return; // 그 사이 내가 직접 뒀으면 그만
      await placeStone(x, y);
      if (gs(getState().room!.game!, getState().room!.players).moves.length === st.moves.length) ninjaKey = null;
    } catch { ninjaKey = null; }
  })();
}

/* ================= 훈수 ================= */
export async function requestHint() {
  const { room, user } = getState();
  const g = room!.game!, k = user!.key, st = gs(g, room!.players), myIdx = g.order.indexOf(k);
  if (!g.hint || st.turn !== myIdx || g.hintUsed?.[k]) return;
  await runTransaction(R(`rooms/${getState().roomId}/game`), (x: Game | null) => markHintRequest(x, g.id, st.moves.length, k, myIdx)).catch(() => {});
}
export function voteHint(x: number, y: number) {
  const { room, user, roomId } = getState();
  if (!room?.game) return;
  const st = gs(room.game, room.players);
  if (!st.req || st.cells[y * st.N + x] !== -1) return;
  void set(R(`rooms/${roomId}/game/hints/${user!.key}`), { x: x + st.off, y: y + st.off, n: st.moves.length });
}
/** 새 훈수 요청이 오면 모두에게 알림 (입장 직후 이전 요청은 알리지 않음) */
function handleHintReq(r: Room) {
  const g = r.status === 'playing' ? r.game : null, k = g?.hintReq ? g.id + ':' + g.hintReq.n : null;
  const roomId = getState().roomId;
  if (hintInit !== roomId) { hintInit = roomId; hintSeen = k; return; }
  if (!k || hintSeen === k) return;
  hintSeen = k;
  if (Object.keys(g!.moves || {}).length !== g!.hintReq!.n) return;
  const mine = g!.order[g!.hintReq!.i] === me().key;
  showBubble('🙏', `${mine ? '나' : g!.names[g!.hintReq!.i]} · 훈수 요청!`, 'r3');
  sfx(3);
}

/* ================= 이모지 리액션 ================= */
export function sendReact(i: number) {
  const { roomId, user } = getState();
  if (!roomId || Date.now() - lastRx < 1200) return;
  lastRx = Date.now();
  void set(R(`rooms/${roomId}/react/${user!.key}`), { e: i, k: Math.random().toString(36).slice(2, 9), t: serverTimestamp() });
}
/** 방 데이터가 올 때마다 새 리액션만 골라 보여줌 (입장 직후 이전 것은 재생하지 않음) */
function handleReacts(r: Room) {
  const rx = r.react || {}, roomId = getState().roomId!;
  if (!seenR || seenR.room !== roomId) {
    seenR = { room: roomId, k: {} };
    for (const [u, v] of Object.entries(rx)) seenR.k[u] = v?.k;
    return;
  }
  for (const [u, v] of Object.entries(rx)) {
    if (!v || seenR.k[u] === v.k) continue;
    seenR.k[u] = v.k;
    if (now() - (v.t || now()) > 8000 || !REACTS[v.e]) continue;
    const who = r.players?.[u] || r.watchers?.[u], mine = u === me().key;
    showBubble(REACTS[v.e][0], `${mine ? '나' : who?.nick || ''} · ${REACTS[v.e][1]}`, 'r' + v.e);
    sfx(v.e);
    if (v.e === 0 && !mine) navigator.vibrate?.([70, 50, 70, 50, 70]);
  }
}

/* ================= 초대 링크 ================= */
export async function shareRoom() {
  const { room, roomId, user } = getState();
  const url = location.origin + location.pathname + '?room=' + encodeURIComponent(roomId!);
  const text = `${user!.nick}님이 오목 한 판 하재요! "${room!.name}"`;
  if (navigator.share) {
    try { await navigator.share({ title: '다같이 오목', text, url }); return; }
    catch (e) { if ((e as Error).name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); } catch {
    const ta = document.createElement('textarea');
    ta.value = url; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch { /* 무시 */ }
    ta.remove();
  }
  setState({ copied: true });
  setTimeout(() => setState({ copied: false }), 2000);
}

export const dismissResult = (gid: number) => setState((s) => ({ dismissed: { ...s.dismissed, [gid]: true } }));

/* ================= 오프라인 AI 대전 (Firebase 없을 때) ================= */
const saveAi = (ai: OfflineAi | null) => { if (ai) ls.set('om_ai', JSON.stringify({ ...ai, thinking: false })); else ls.del('om_ai'); };
function setAi(ai: OfflineAi | null) { saveAi(ai); setState({ ai }); }

export function startAi(humanFirst: boolean) {
  const N = 15, lv = (ls.get('om_lv') || 'normal') as Level;
  setAi({ N, cells: new Array(N * N).fill(-1), human: humanFirst ? 0 : 1, turn: 0, last: null, line: null, over: null, lv, thinking: false });
  setState({ view: 'ai', sel: null });
  if (!humanFirst) aiTurn();
}
export function exitAi() { setAi(null); setState({ view: 'lobby', tab: 'ai' }); }

function putAi(a: OfflineAi, x: number, y: number, p: number): OfflineAi {
  let n: OfflineAi = { ...a, cells: a.cells.slice(), last: { x, y, p }, turn: 1 - p };
  n.cells[y * n.N + x] = p;
  const line = fiveAt(n.cells, n.N, x, y, solo, true);
  if (line) n = { ...n, line, over: p === a.human ? 'win' : 'lose' };
  else if (!n.cells.includes(-1)) n.over = 'draw';
  else if (nearEdge(x, y, n.N) && n.N + 4 <= GROW_MAX) {
    n = { ...n, cells: growCells(n.cells, n.N), N: n.N + 4, last: { x: x + 2, y: y + 2, p } };
    setState({ sel: null });
  }
  return n;
}
function aiTurn() {
  const a0 = getState().ai!;
  setAi({ ...a0, thinking: true });
  setTimeout(() => {
    const a = getState().ai;
    if (!a || a.cells !== a0.cells) return;
    const ai = 1 - a.human, mv = aiMove(a.cells, a.N, ai, a.human, a.lv, 'kr');
    setAi({ ...putAi(a, mv.x, mv.y, ai), thinking: false });
  }, 250);
}
export function tapAi(x: number, y: number) {
  const { ai: a, sel } = getState();
  if (!a || a.over || a.thinking || a.turn !== a.human || a.cells[y * a.N + x] !== -1) return;
  if (forbid33(a.cells, a.N, x, y, a.human, solo)) { setState({ sel: null }); return flash('🚫 33은 둘 수 없어요'); }
  if (sel && sel.x === x && sel.y === y) return placeAi();
  setState({ sel: { x, y, N: a.N } });
}
export function placeAi() {
  const { ai: a, sel } = getState();
  if (!a || !sel) return;
  setState({ sel: null });
  const n = putAi(a, sel.x, sel.y, a.human);
  setAi(n);
  if (!n.over) aiTurn();
}

/* ================= 시작 ================= */
export function init() {
  const muted = ls.get('om_mute') === '1';
  let user = null;
  try { const u = JSON.parse(ls.get('om_user') || 'null'); if (u?.key && u?.nick) user = u; } catch { /* 무시 */ }
  const t = ls.get('om_tab') as Tab | null;
  const tab: Tab = !cfgOk ? 'ai' : t === 'rooms' || t === 'rank' || t === 'ai' ? t : 'rooms';
  setState({ muted, user, view: !cfgOk ? 'lobby' : user ? 'lobby' : 'login', tab });

  // 하던 오프라인 AI 대전 복원
  try {
    const a = JSON.parse(ls.get('om_ai') || 'null') as OfflineAi | null;
    if (a?.cells && getState().view === 'lobby') {
      setState({ ai: a, view: 'ai' });
      if (!a.over && a.turn !== a.human) aiTurn();
    }
  } catch { /* 무시 */ }

  // 초대 링크 (?room=)
  const q = new URLSearchParams(location.search).get('room');
  if (q) {
    ls.set('om_invite', q);
    history.replaceState(null, '', location.pathname + location.hash);
    if (!user && cfgOk) setState({ msg: '초대받은 방이 있어요. 로그인하면 바로 들어가요!' });
    if (getState().view === 'ai') setState({ view: 'lobby', tab: 'rooms' });
  }

  if (db) {
    // 연결될 때마다 내 자리를 다시 표시
    onValue(R('.info/connected'), (s) => {
      connected = s.val() === true;
      if (connected && getState().roomId && getState().room) markPresent();
    });
    if (user) void resumeRoom();
  }

  // 끊긴 사람이 있으면 유예 시간이 지났는지 주기적으로 다시 판단
  setInterval(() => {
    const { view, room } = getState();
    if (view === 'room' && room && Object.values(room.players || {}).some((p) => p?.on === false)) { onRoom(); setState({}); }
  }, 3000);
  // 시간제한: 마지막 5초 삑, 시간 초과 시 차례 넘김 (누구 화면에서든 먼저 본 사람이 처리)
  setInterval(() => {
    const { view, room: r, user: u, muted: m } = getState();
    if (view !== 'room' || !r || r.status !== 'playing' || !r.game?.limit || !u) return;
    const g = r.game, st = gs(g, r.players);
    if (st.turn < 0) return;
    const left = st.deadline - now(), sec = Math.max(0, Math.ceil(left / 1000)), mine = st.turn === g.order.indexOf(u.key);
    const bk = g.id + ':' + st.moves.length + ':' + sec;
    if (mine && sec > 0 && sec <= 5 && beepKey !== bk) { beepKey = bk; if (!m) beep(sec === 1); }
    if (g.order.includes(u.key) && left < -(mine ? 300 : 1500)) passTurn(g, st);
  }, 250);
  setInterval(driveAi, 1500); // 놓친 AI 차례 복구
  setInterval(driveNinja, 1000);

  // 백그라운드에서 돌아오면 바로 다시 연결
  const wake = () => { if (db) goOnline(db); setState({}); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) wake(); });
  window.addEventListener('online', wake);
  // 모바일은 사용자가 한 번 눌러야 소리가 남
  document.addEventListener('click', () => { if (!getState().muted) wakeAudio(); }, { capture: true });
}

export { aiName, LV };
