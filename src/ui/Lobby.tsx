import { useEffect, useState } from 'react';
import { LIMITS, LV, POINT } from '../game/constants';
import { aliveIds, seats } from '../game/state';
import type { Level } from '../game/types';
import { cfgOk, now } from '../net/firebase';
import { ls } from '../net/storage';
import { createAiRoom, createRoom, enterRoom, joinRoom, loadRank, logout, setTab, startAi, unwatchRooms, watchRooms } from '../net/session';
import { useApp, type Tab } from '../store';
import { Spin } from './parts';

const TABS: [Tab, string][] = [['rooms', '방 목록'], ['rank', '랭킹'], ['ai', 'AI 대전']];

export function Lobby() {
  const { tab, msg, user } = useApp();
  return (
    <>
      <div className="tabs">
        {TABS.map(([k, t]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{t}</button>)}
      </div>
      {msg && <p className="msg">{msg}</p>}
      {!cfgOk && <div className="err" style={{ marginTop: 12 }}>Firebase 설정 전이라 온라인 기능은 꺼져 있어요. AI 대전만 할 수 있어요.</div>}
      {tab === 'rooms' && cfgOk && <RoomsTab />}
      {tab === 'rank' && cfgOk && <RankTab />}
      {tab === 'ai' && <AiTab />}
      {user && <button className="full" style={{ background: 'transparent', color: 'var(--dim)' }} onClick={logout}>로그아웃</button>}
    </>
  );
}

function RoomsTab() {
  const { rooms, user } = useApp();
  const [name, setName] = useState('');
  const [max, setMax] = useState(4);
  const [limit, setLimit] = useState(+(ls.get('om_limit') || 0));
  useEffect(() => { watchRooms(); return unwatchRooms; }, []);

  const list = Object.entries(rooms || {})
    .filter(([, r]) => r && !r.priv && aliveIds(r, now()).length)
    .sort((a, b) => (b[1].created || 0) - (a[1].created || 0));

  return (
    <>
      <div className="card">
        <h2>방 만들기</h2>
        <div className="row">
          <input className="grow" type="text" maxLength={16} placeholder={user!.nick + '의 방'} style={{ flex: '1 1 160px' }} value={name} onChange={(e) => setName(e.target.value)} />
          <select style={{ width: 'auto', flex: '0 0 110px' }} value={max} onChange={(e) => setMax(+e.target.value)}>
            {[2, 3, 4].map((n) => <option key={n} value={n}>최대 {n}명</option>)}
          </select>
          <select style={{ flex: '1 1 100%' }} value={limit} onChange={(e) => setLimit(+e.target.value)}>
            {LIMITS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
          <button className="pri" style={{ flex: '1 1 100%' }} onClick={() => void createRoom(name, max, limit)}>만들기</button>
        </div>
      </div>
      <div className="card">
        <h2>방 목록</h2>
        {rooms === null ? <p className="note"><Spin />불러오는 중</p>
          : !list.length ? <p className="note">열린 방이 없어요. 방을 만들어보세요!</p>
          : (
            <ul className="list">
              {list.map(([id, r]) => {
                const n = seats(r, now()), play = r.status === 'playing', full = n >= r.max;
                return (
                  <li key={id}>
                    <div className="grow">
                      <div className="rname">{r.name}</div>
                      <div className="row" style={{ gap: 6, marginTop: 2 }}>
                        <span className={'badge' + (play ? ' live' : '')}>{play ? '게임 중' : '대기 중'}</span>
                        <span className="badge">{n}/{r.max}명</span>
                        {r.team && r.max === 4 && <span className="badge">팀전</span>}
                        {!!r.limit && <span className="badge">⏱ {r.limit}초</span>}
                        {r.ai && <span className="badge">🤖 {LV[r.ai]}</span>}
                        {r.hint && <span className="badge">🙏 훈수</span>}
                        {r.watchers && <span className="badge">👀 {Object.keys(r.watchers).length}</span>}
                      </div>
                    </div>
                    {play || full
                      ? <button onClick={() => enterRoom(id, 'watch')}>👀 관전</button>
                      : <button onClick={() => void joinRoom(id)}>입장</button>}
                  </li>
                );
              })}
            </ul>
          )}
      </div>
    </>
  );
}

function RankTab() {
  const { rank, user } = useApp();
  useEffect(() => { void loadRank(); }, []);
  return (
    <div className="card">
      <h2>랭킹</h2>
      <p className="note">게임에서 1등(팀전은 이긴 팀 전원)이 {POINT}점을 받아요.</p>
      {rank === null ? <p className="note"><Spin />불러오는 중</p>
        : !rank.length ? <p className="note">아직 기록이 없어요</p>
        : (
          <ul className="list">
            {rank.map((u, i) => (
              <li key={u.nick} style={u.nick === user?.nick ? { fontWeight: 700 } : undefined}>
                <span className="rank">{i + 1}</span>
                <span className="grow rname">{u.nick}</span>
                <span className="badge">{u.wins || 0}승 / {u.games || 0}판</span>
                <span className="pts">{u.score || 0}점</span>
              </li>
            ))}
          </ul>
        )}
      <button className="full" onClick={() => void loadRank()}>새로고침</button>
    </div>
  );
}

function AiTab() {
  const { user } = useApp();
  const [lv, setLv] = useState<Level>((ls.get('om_lv') as Level) || 'normal');
  const [pub, setPub] = useState(ls.get('om_aipub') !== '0');
  const online = cfgOk && !!user;
  const pickLv = (k: Level) => { ls.set('om_lv', k); setLv(k); };
  const start = (humanFirst: boolean) => (online ? void createAiRoom(humanFirst, pub) : startAi(humanFirst));
  return (
    <div className="card">
      <h2>AI 대전</h2>
      <p className="note">
        컴퓨터와 1:1 · 국룰(33 금지, 6목 무효) · 판이 가장자리부터 넓어져요. 랭킹 점수에는 들어가지 않아요.
        {online && ' 공개로 하면 다른 사람이 방 목록에서 관전하고 훈수도 둘 수 있어요.'}
      </p>
      {online && (
        <label className="chk"><input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} /> 👀 관전 공개 (방 목록에 보여요)</label>
      )}
      <label>난이도</label>
      <div className="seg">
        {(Object.entries(LV) as [Level, string][]).map(([k, t]) => <button key={k} aria-pressed={lv === k} onClick={() => pickLv(k)}>{t}</button>)}
      </div>
      <label>순서</label>
      <div className="seg" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <button className="pri" onClick={() => start(true)}>내가 먼저 (흑)</button>
        <button onClick={() => start(false)}>AI 먼저 (백)</button>
      </div>
    </div>
  );
}
