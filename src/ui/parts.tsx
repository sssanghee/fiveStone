import { useEffect, useState } from 'react';
import { COLORS, REACTS } from '../game/constants';
import { spectators, type GameView } from '../game/state';
import type { Game, Room } from '../game/types';
import { now } from '../net/firebase';
import { sendReact, toggleMute } from '../net/session';
import { useApp } from '../store';

/** interval(ms)마다 다시 그리게 하는 훅 (남은 시간 표시용) */
function useTick(ms: number) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(t); }, [ms]);
}

/** 플레이어 돌 색 표시 (판의 돌과 같은 모양) */
export function StonePip({ p }: { p: number }) {
  const hi = p === 1 ? '#ffffff' : 'rgba(255,255,255,.55)';
  return (
    <span className="pip" aria-hidden="true">
      <i style={{ background: `radial-gradient(circle at 35% 35%, ${hi} 0 8%, ${COLORS[p]} 32%)` }} />
    </span>
  );
}

export function Players({ order, names, st, team, me, onTap }: { order: string[]; names: string[]; st?: GameView; team?: boolean; me: string; onTap?: (u: string) => void }) {
  const { ninja } = useApp();
  return (
    <div className="players">
      {order.map((u, i) => (
        <div key={u} className={'pl' + (st?.turn === i ? ' turn' : '')} style={st && !st.present[i] ? { opacity: 0.4 } : undefined} onClick={onTap && (() => onTap(u))}>
          <StonePip p={i} />
          {team && <span className={'team ' + (i % 2 ? 'tB' : 'tA')}>{i % 2 ? 'B' : 'A'}팀</span>}
          <span className="nm">{names[i]}{u === me && ' (나)'}{u === me && onTap && ninja && ' 🥷'}{st?.away[i] && st.present[i] && ' 💤'}</span>
        </div>
      ))}
    </div>
  );
}

export function Watchers({ room, me }: { room: Room; me: string }) {
  const w = Object.entries(room.watchers || {});
  if (!w.length) return null;
  return (
    <p className="note" style={{ textAlign: 'center', marginTop: 8 }}>
      👀 관전 {w.length}명 · {w.map(([u, x]) => x.nick + (u === me ? ' (나)' : '')).join(', ')}
    </p>
  );
}

export function ReactionBar() {
  const { muted } = useApp();
  return (
    <div className="rbar">
      {REACTS.map(([e, t], i) => <button key={i} aria-label={t} title={t} onClick={() => sendReact(i)}>{e}</button>)}
      <button className="mute" aria-label={'효과음 ' + (muted ? '켜기' : '끄기')} onClick={toggleMute}>{muted ? '🔇' : '🔊'}</button>
    </div>
  );
}

/** 누구 차례인지 + 남은 시간 + 시간 초과 안내 */
export function TurnStatus({ g, st, mine }: { g: Game; st: GameView; mine: boolean }) {
  useTick(g.limit ? 250 : 60_000);
  const tn = st.turn >= 0 ? g.names[st.turn] : '';
  const left = st.deadline - now(), sec = Math.max(0, Math.ceil(left / 1000));
  return (
    <>
      <div className="status">
        {mine ? '내 차례예요' : tn + (st.away[st.turn] ? '님 연결 끊김 · 잠시 기다려요' : '님 차례')}
        {!!g.limit && <span className="tl">{sec}초</span>}
      </div>
      {!!g.limit && (
        <div className="tbar"><i className={sec <= 5 ? 'hot' : ''} style={{ width: Math.max(0, Math.min(100, left / (g.limit * 10))) + '%' }} /></div>
      )}
      {st.lastMv?.pass && <p className="note" style={{ textAlign: 'center', margin: '-4px 0 8px' }}>⌛ {g.names[st.lastMv.i]}님 시간 초과로 차례가 넘어갔어요</p>}
    </>
  );
}

/** 훈수 요청 안내. myIdx < 0 이면 관전자 화면 */
export function HintBanner({ room, g, st, myIdx, me }: { room: Room; g: Game; st: GameView; myIdx: number; me: string }) {
  if (!st.req) return null;
  const who = g.names[st.req.i], ns = Object.keys(spectators(room, now())).length, nv = st.votes.length;
  if (myIdx < 0) {
    const voted = g.hints?.[me]?.n === st.moves.length;
    return (
      <div className="hint">🙏 {who}님이 훈수를 요청했어요!
        <small>{voted ? '추천했어요 · 다른 칸을 누르면 바꿀 수 있어요' : '둘 자리를 눌러 추천해주세요'} · {nv}/{ns}명 응답</small>
      </div>
    );
  }
  return (
    <div className="hint">🙏 {st.req.i === myIdx ? '훈수 받는 중' : who + '님 훈수 받는 중'} · {nv}/{ns}명 응답
      <small>주황색이 진할수록 많이 추천한 자리예요</small>
    </div>
  );
}

/** 화면에 떠오르는 리액션 말풍선 */
export function Bubbles() {
  const { bubbles } = useApp();
  return (
    <div className="fx" aria-live="polite">
      {bubbles.map((b, i) => (
        // 여러 개면 줄을 나눠서 겹치지 않게
        <div key={b.id} className={'rx ' + b.cls} style={{ top: 8 + (i % 3) * 40 }}>
          <span className="e">{b.emoji}</span><span className="t">{b.text}</span>
        </div>
      ))}
    </div>
  );
}

export const Spin = () => <span className="spin" />;
