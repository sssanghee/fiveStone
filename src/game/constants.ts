import type { Level } from './types';

/** 1등(팀전은 이긴 팀 전원)이 받는 점수 */
export const POINT = 5;
/** 연결이 끊겨도 이 시간(ms) 동안은 자리를 지켜줌 (백그라운드 전환 등) */
export const GRACE = 180_000;
/** 판 자동 확장 최대 크기 */
export const GROW_MAX = 31;
/** 훈수 요청하면 그 수의 시간제한 +15초 */
export const HINT_BONUS = 15_000;
/** 방에서 AI가 차지하는 자리의 id */
export const AI = 'AI';

export const COLORS = ['#151515', '#f6f5ef', '#e0383e', '#2f6fe0'];
export const LV: Record<Level, string> = { easy: '쉬움', normal: '보통', hard: '어려움' };
export const LIMITS: [number, string][] = [
  [0, '시간제한 없음'],
  [15, '한 수 15초'],
  [30, '한 수 30초'],
  [60, '한 수 60초'],
];
export const REACTS: [string, string][] = [
  ['⏰', '빨리 둬!'],
  ['😭', '흑흑'],
  ['😂', 'ㅋㅋㅋ'],
  ['👍', '나이스!'],
  ['😱', '헉!'],
];
