import { useApp } from '../store';
import { Lobby } from './Lobby';
import { Login } from './Login';
import { OfflineAi } from './OfflineAi';
import { Bubbles } from './parts';
import { Room } from './Room';

export function App() {
  const { view, user } = useApp();
  return (
    <div className="wrap">
      <h1>다같이 오목 <small>{user ? user.nick + '님' : ''}</small></h1>
      {view === 'login' && <Login />}
      {view === 'lobby' && <Lobby />}
      {view === 'room' && <Room />}
      {view === 'ai' && <OfflineAi />}
      <Bubbles />
    </div>
  );
}
