import { GROW_MAX, LIMITS, LV, POINT } from '../game/constants';
import { alive, hostOf, lastBoard, spectators } from '../game/state';
import type { Level, Room as RoomT } from '../game/types';
import { now } from '../net/firebase';
import {
  dismissResult, gs, leaveRoom, joinRoom, placeSelected, requestHint, setAiSeat, setRoomOpt, shareRoom, startGame, tapCell, tapPlayer, voteHint,
} from '../net/session';
import { useApp } from '../store';
import { Board } from './Board';
import { HintBanner, Players, ReactionBar, Spin, TurnStatus, Watchers } from './parts';

export function Room() {
  const { room: r, user, dismissed, watchedGid, msg } = useApp();
  if (!r) return <div className="card"><p className="note"><Spin />방에 들어가는 중</p></div>;
  const me = user!.key;
  const flash = msg ? <p className="msg">{msg}</p> : null;

  // 방금 끝난 판의 결과 (참가자, 또는 그 판을 관전한 사람)
  if (r.status === 'waiting' && r.last && !dismissed[r.last.gid] && (r.last.order.includes(me) || watchedGid === r.last.gid)) return <Result room={r} me={me} />;
  if (r.status === 'playing' && r.game?.order.includes(me)) return <>{flash}<Play room={r} me={me} /></>;
  if (r.status === 'playing' && r.game) return <>{flash}<Watch room={r} me={me} /></>;
  return <>{flash}<Waiting room={r} me={me} /></>;
}

function Result({ room: r, me }: { room: RoomT; me: string }) {
  const L = r.last!, { N, cells, last } = lastBoard(L);
  const wn = L.winners.map((u) => L.names[L.order.indexOf(u)]);
  return (
    <>
      <div className="banner">
        <b>{L.winners.length ? (L.winners.includes(me) ? `승리! 🎉 +${POINT}점` : wn.join(', ') + ' 승리') : '무승부'}</b>
        {L.reason}{L.team && L.winners.length ? ` · 팀 전원 +${POINT}점` : ''}
      </div>
      <Players order={L.order} names={L.names} team={L.team} me={me} />
      <Board N={N} cells={cells} last={last} line={L.line} />
      <ReactionBar />
      <button className="pri full" onClick={() => dismissResult(L.gid)}>대기방으로</button>
      <Watchers room={r} me={me} />
    </>
  );
}

function Play({ room: r, me }: { room: RoomT; me: string }) {
  const { sel } = useApp();
  const g = r.game!, st = gs(g, r.players), myIdx = g.order.indexOf(me), mine = st.turn === myIdx;
  const selNow = mine && sel?.N === st.N ? sel : null;
  const used = !!g.hintUsed?.[me], ns = Object.keys(spectators(r, now())).length;
  return (
    <>
      <Players order={g.order} names={g.names} st={st} team={g.team} me={me} onTap={tapPlayer} />
      <TurnStatus g={g} st={st} mine={mine} />
      <HintBanner room={r} g={g} st={st} myIdx={myIdx} me={me} />
      <Board N={st.N} cells={st.cells} last={st.last} sel={selNow} selP={myIdx} heat={st.heat} ban={mine ? st.ban : null} onTap={tapCell} />
      <div className="row" style={{ marginTop: 10 }}>
        <button className="grow" onClick={() => void leaveRoom()}>나가기</button>
        <button className="red grow" style={{ flex: 2 }} disabled={!selNow} onClick={placeSelected}>
          {mine ? (selNow ? '여기에 두기' : '자리를 고르세요') : '기다리는 중'}
        </button>
      </div>
      {g.hint && (
        <button className="full" style={{ marginTop: 8 }} disabled={!mine || used || !!st.req || !ns} onClick={() => void requestHint()}>
          {used ? '🙏 훈수 요청 다 썼어요' : !ns ? '🙏 훈수 요청 (관전자가 없어요)' : `🙏 훈수 요청 · 1회 남음${g.limit ? ' · +15초' : ''}`}
        </button>
      )}
      <ReactionBar />
      <Watchers room={r} me={me} />
      <p className="note">
        칸을 누르면 미리보기가 보이고, 같은 칸을 한 번 더 누르거나 버튼을 누르면 둬요.
        {st.rule === 'kr' && ' 국룰: 33 금지(빨간 × 자리), 6목 이상은 승리 아님.'}
        {g.grow && ' 가장자리에 두면 판이 넓어져요.'}
        {g.team && ' 팀전: 같은 팀 돌끼리 이어도 5목이에요.'}
      </p>
    </>
  );
}

/** 관전 화면 (관전자 + 이번 판에 안 낀 대기자). 훈수 요청 중이면 판을 눌러 추천 */
function Watch({ room: r, me }: { room: RoomT; me: string }) {
  const { mode } = useApp();
  const g = r.game!, st = gs(g, r.players);
  const hv = g.hints?.[me], myVote = st.req && hv && hv.n === st.moves.length ? { x: hv.x - st.off, y: hv.y - st.off } : null;
  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="badge live">👀 관전 중</span>
        <span className="note" style={{ margin: 0 }}>{r.name}</span>
      </div>
      <Players order={g.order} names={g.names} st={st} team={g.team} me={me} />
      <TurnStatus g={g} st={st} mine={false} />
      <HintBanner room={r} g={g} st={st} myIdx={-1} me={me} />
      <Board N={st.N} cells={st.cells} last={st.last} heat={st.heat} sel={myVote} selP={st.turn} onTap={voteHint} />
      <div className="row" style={{ marginTop: 10 }}>
        <button className="grow" onClick={() => void leaveRoom()}>나가기</button>
        <button className="grow" disabled style={{ flex: 2 }}>{mode === 'watch' ? '관전 중' : '다음 판부터 함께해요'}</button>
      </div>
      <ReactionBar />
      <Watchers room={r} me={me} />
    </>
  );
}

function Waiting({ room: r, me }: { room: RoomT; me: string }) {
  const { mode, copied, roomId } = useApp();
  const host = hostOf(r, now()), isHost = host === me, watching = mode === 'watch';
  const ps = Object.entries(r.players || {}).filter(([, p]) => alive(p, now())).sort((a, b) => a[1].t - b[1].t);
  const n = ps.length + (r.ai ? 1 : 0);
  return (
    <>
      <div className="card">
        <div className="row">
          <h2 className="grow" style={{ margin: 0 }}>{r.name}</h2>
          {watching && <span className="badge live">👀 관전 중</span>}
          <span className="badge">{n}/{r.max}명</span>
        </div>
        <ul className="list" style={{ marginTop: 8 }}>
          {ps.map(([u, p]) => (
            <li key={u}>
              <span className="grow rname">{u === host && '👑 '}{p.nick}{u === me && ' (나)'}{p.on === false && ' 💤'}</span>
              {u === host && <span className="badge">방장</span>}
            </li>
          ))}
          {r.ai && (
            <li>
              <span className="grow rname">🤖 AI · {LV[r.ai]}</span>
              {isHost && <button style={{ minHeight: 36 }} onClick={() => setAiSeat(null)}>빼기</button>}
            </li>
          )}
        </ul>
        {isHost && !r.ai && n < r.max && (
          <div className="row" style={{ marginTop: 8, gap: 6 }}>
            <span className="note" style={{ margin: 0 }}>🤖 AI 넣기</span>
            {(Object.entries(LV) as [Level, string][]).map(([k, t]) => <button key={k} style={{ flex: 1, minHeight: 38 }} onClick={() => setAiSeat(k)}>{t}</button>)}
          </div>
        )}
        {r.max === 4 && !r.ai && <Opt k="tm" host={isHost} checked={!!r.team} onChange={(v) => setRoomOpt('team', v)}>팀전 (4명일 때 2:2, 같은 팀 돌끼리 이어도 5목)</Opt>}
        <Opt k="hm" host={isHost} checked={!!r.hint} onChange={(v) => setRoomOpt('hint', v)}>🙏 훈수 허용 (한 판에 1번, 관전자들이 히트맵으로 추천)</Opt>
        <Opt k="rk" host={isHost} checked={r.rule !== 'free'} onChange={(v) => setRoomOpt('rule', v ? 'kr' : 'free')}>🚫 국룰 (33 금지, 6목 이상 무효)</Opt>
        <Opt k="gw" host={isHost} checked={!!r.grow} onChange={(v) => setRoomOpt('grow', v)}>📐 판 자동 확장 (가장자리에 두면 넓어져서 무승부가 거의 없음, 최대 {GROW_MAX}줄)</Opt>
        <Opt k="pv" host={isHost} checked={!r.priv} onChange={(v) => setRoomOpt('priv', !v)}>👀 방 목록에 공개 (끄면 링크로만 들어올 수 있어요)</Opt>
        <label htmlFor="tlim" style={{ marginTop: 12 }}>시간제한</label>
        <select id="tlim" disabled={!isHost} value={r.limit || 0} onChange={(e) => setRoomOpt('limit', +e.target.value || 0)}>
          {LIMITS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>
        <p className="note">
          {n >= 3 ? '19×19 판' : '15×15 판'}
          {!!r.limit && ` · 한 수 ${r.limit}초, 넘기면 차례가 넘어가요`}
          {r.ai && ' · AI가 끼면 랭킹 점수 없음'}
          {' · 순서는 시작할 때 무작위로 정해져요'}
          {r.team && n === 4 && ' · A팀(1·3번) vs B팀(2·4번)'}
        </p>
        {watching
          ? <button className="red full" disabled={n >= r.max} onClick={() => void joinRoom(roomId!)}>{n >= r.max ? '자리가 꽉 찼어요' : '🙋 참가하기'}</button>
          : isHost
            ? <button className="red full" disabled={n < 2} onClick={() => void startGame()}>{n < 2 ? '2명 이상 모이면 시작할 수 있어요' : '게임 시작'}</button>
            : <p className="note" style={{ marginTop: 12 }}><Spin />방장이 시작하길 기다리는 중</p>}
        <button className="pri full" style={{ marginTop: 10 }} onClick={() => void shareRoom()}>
          {copied ? '✅ 링크가 복사됐어요' : n < r.max ? '🔗 초대 링크 공유' : '🔗 관전 링크 공유'}
        </button>
        <button className="full" onClick={() => void leaveRoom()}>방 나가기</button>
        <Watchers room={r} me={me} />
      </div>
      {r.last && (
        <p className="note" style={{ textAlign: 'center' }}>
          지난 판: {r.last.winners.length ? r.last.winners.map((u) => r.last!.names[r.last!.order.indexOf(u)]).join(', ') + ' 승리' : '무승부'}
        </p>
      )}
    </>
  );
}

/** 방장만 바꿀 수 있는 대기방 옵션 */
function Opt({ k, host, checked, onChange, children }: { k: string; host: boolean; checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="chk" style={{ marginTop: 6 }}>
      <input type="checkbox" id={k} checked={checked} disabled={!host} onChange={(e) => onChange(e.target.checked)} /> {children}
    </label>
  );
}
