import { useState } from 'react';
import { ls } from '../net/storage';
import { login } from '../net/session';
import { useApp } from '../store';
import { Spin } from './parts';

export function Login() {
  const { busy, msg } = useApp();
  const [nick, setNick] = useState(ls.get('om_last') || '');
  const [pin, setPin] = useState('');
  return (
    <div className="card">
      <h2>로그인</h2>
      <p className="note">닉네임과 PIN 4자리만 있으면 어느 브라우저에서든 같은 기록으로 이어져요. 처음 쓰는 닉네임이면 자동으로 가입돼요.</p>
      <form onSubmit={(e) => { e.preventDefault(); void login(nick, pin); }}>
        <label htmlFor="nk">닉네임</label>
        <input id="nk" type="text" maxLength={10} autoComplete="username" value={nick} onChange={(e) => setNick(e.target.value)} />
        <label htmlFor="pn">PIN (숫자 4자리)</label>
        <input id="pn" type="password" inputMode="numeric" maxLength={4} autoComplete="current-password" value={pin} onChange={(e) => setPin(e.target.value)} />
        <button className="pri full" disabled={busy}>{busy ? <><Spin />확인 중</> : '시작하기'}</button>
      </form>
      <p className="msg">{msg}</p>
    </div>
  );
}
