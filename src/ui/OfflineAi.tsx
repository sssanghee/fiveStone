import { useMemo } from 'react';
import { COLORS, LV } from '../game/constants';
import { bannedPoints, solo } from '../game/rules';
import { exitAi, placeAi, startAi, tapAi } from '../net/session';
import { useApp } from '../store';
import { Board } from './Board';
import { Spin } from './parts';

/** Firebase 없이 브라우저 안에서만 하는 AI 대전 */
export function OfflineAi() {
  const { ai: a, user, sel, msg } = useApp();
  const mine = !!a && !a.over && !a.thinking && a.turn === a.human;
  const ban = useMemo(() => (a && mine ? bannedPoints(a.cells, a.N, a.human, solo) : []), [a, mine]);
  if (!a) return null;
  const nick = user?.nick || '나';
  const names = a.human === 0 ? [nick, 'AI'] : ['AI', nick];
  return (
    <>
      {msg && <p className="msg">{msg}</p>}
      <div className="players">
        {[0, 1].map((i) => (
          <div key={i} className={'pl' + (!a.over && a.turn === i ? ' turn' : '')}>
            <span className="dot" style={{ background: COLORS[i] }} />
            <span className="nm">{names[i]}{i !== a.human && ' · ' + LV[a.lv]}</span>
          </div>
        ))}
      </div>
      <div className="status">
        {a.over ? { win: '이겼어요! 🎉', lose: 'AI가 이겼어요', draw: '무승부' }[a.over] : a.thinking ? <><Spin />AI가 생각 중</> : '내 차례예요'}
      </div>
      <Board N={a.N} cells={a.cells} last={a.last} line={a.line} sel={mine ? sel : null} selP={a.human} ban={ban} onTap={tapAi} />
      <div className="row" style={{ marginTop: 10 }}>
        <button className="grow" onClick={exitAi}>나가기</button>
        {a.over
          ? <button className="red grow" style={{ flex: 2 }} onClick={() => startAi(a.human === 0)}>한 판 더</button>
          : <button className="red grow" style={{ flex: 2 }} disabled={!mine || !sel} onClick={placeAi}>{sel ? '여기에 두기' : '자리를 고르세요'}</button>}
      </div>
    </>
  );
}
