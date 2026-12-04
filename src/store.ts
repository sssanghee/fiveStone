import { useSyncExternalStore } from 'react';
import type { Cells, Level, Mode, Room, UserRec, XY } from './game/types';

export type View = 'login' | 'lobby' | 'room' | 'ai';
export type Tab = 'rooms' | 'rank' | 'ai';

export interface User { key: string; nick: string }

/** 오프라인(Firebase 없이) AI 대전 */
export interface OfflineAi {
  N: number;
  cells: Cells;
  human: number;
  turn: number;
  last: { x: number; y: number; p: number } | null;
  line: XY[] | null;
  over: 'win' | 'lose' | 'draw' | null;
  lv: Level;
  thinking: boolean;
}

export interface Bubble { id: number; emoji: string; text: string; cls: string }

export interface AppState {
  user: User | null;
  view: View;
  tab: Tab;
  rooms: Record<string, Room> | null;
  rank: UserRec[] | null;
  roomId: string | null;
  mode: Mode;
  room: Room | null;
  /** 고른 칸 (판 크기와 함께 기억: 판이 넓어지면 무효) */
  sel: { x: number; y: number; N: number } | null;
  dismissed: Record<number, boolean>;
  watchedGid: number | null;
  ai: OfflineAi | null;
  msg: string;
  busy: boolean;
  copied: boolean;
  muted: boolean;
  bubbles: Bubble[];
  /** 숨은 기능: 내 차례를 초고수가 대신 둠 (내 화면에만 있는 상태, 서버에 안 올림) */
  ninja: boolean;
}

let state: AppState = {
  user: null, view: 'login', tab: 'rooms', rooms: null, rank: null,
  roomId: null, mode: 'play', room: null, sel: null, dismissed: {}, watchedGid: null,
  ai: null, msg: '', busy: false, copied: false, muted: false, bubbles: [], ninja: false,
};
const subs = new Set<() => void>();

export const getState = () => state;
export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => { subs.add(f); return () => subs.delete(f); };
export const useApp = () => useSyncExternalStore(subscribe, getState);
