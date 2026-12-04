/** 판의 칸: -1 빈칸, 0~3 플레이어 순번 */
export type Cells = number[];
/** 플레이어 순번 → 같은 편 번호 (팀전이면 i % 2) */
export type Side = (i: number) => number;
export type XY = [number, number];

export type Level = 'easy' | 'normal' | 'hard';
export type Rule = 'kr' | 'free';
export type Mode = 'play' | 'watch';

export interface Player {
  nick: string;
  /** 입장 시각 (방장 순서 기준) */
  t: number;
  /** false면 연결 끊김 */
  on?: boolean;
  /** 연결이 끊긴 서버 시각 */
  seen?: number;
}

export interface Watcher {
  nick: string;
  t: number;
}

/** 저장되는 수. 좌표는 판이 넓어져도 변하지 않는 절대좌표 */
export interface Move {
  i: number;
  x?: number;
  y?: number;
  pass?: boolean;
  t?: number;
}

export interface Hint {
  x: number;
  y: number;
  /** 몇 번째 수에 대한 추천인지 */
  n: number;
}

export interface Game {
  id: number;
  size: number;
  /** 판 왼쪽 위의 절대좌표. 판이 넓어질수록 작아짐 */
  off?: number;
  order: string[];
  names: string[];
  team?: boolean;
  limit?: number;
  hint?: boolean;
  ai?: Level | null;
  rule?: Rule;
  grow?: boolean;
  started?: number;
  moves?: Record<string, Move>;
  hintReq?: { i: number; n: number } | null;
  hintUsed?: Record<string, boolean>;
  hints?: Record<string, Hint> | null;
}

export interface LastGame {
  gid: number;
  winners: string[];
  reason: string;
  line: XY[] | null;
  size: number;
  off?: number;
  order: string[];
  names: string[];
  team: boolean;
  moves: Record<string, Move> | null;
}

export interface Reaction {
  e: number;
  k: string;
  t: number;
}

export interface Room {
  name: string;
  max: number;
  limit?: number;
  team?: boolean;
  hint?: boolean;
  ai?: Level | null;
  priv?: boolean;
  rule?: Rule;
  grow?: boolean;
  status: 'waiting' | 'playing';
  created: number;
  players?: Record<string, Player>;
  watchers?: Record<string, Watcher>;
  game?: Game | null;
  last?: LastGame | null;
  react?: Record<string, Reaction>;
}

export interface UserRec {
  nick: string;
  pin: string;
  score: number;
  wins: number;
  games: number;
  created: number;
}
