import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { init } from './net/session';
import { App } from './ui/App';
import './styles.css';

// 카카오톡 인앱 브라우저 → 외부 브라우저로
if (/KAKAOTALK/i.test(navigator.userAgent)) {
  location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href);
}

init();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
