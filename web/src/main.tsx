import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { StoredSession } from '@multicam/shared';
import { api, onSessionExpired } from './api.ts';
import { ForgotPage } from './pages/ForgotPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { RoomPage } from './pages/RoomPage.tsx';
import { LibraryPage } from './pages/LibraryPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { TabBar, type View } from './components/TabBar.tsx';
import './styles.css';

function App() {
  const [session, setSession] = useState<StoredSession | null | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [view, setView] = useState<View>('room');
  /** Đang chọn video: thanh thao tác thay cho thanh tab */
  const [selecting, setSelecting] = useState(false);

  useEffect(() => {
    api.getSession().then((s) => setSession(s?.account_role === 'controller' ? s : null));
    return onSessionExpired(() => {
      setNotice('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại');
      setSession(null);
    });
  }, []);

  if (session === undefined) return <div className="splash">Đang tải…</div>;
  if (!session && forgot)
    return (
      <ForgotPage
        onBack={() => setForgot(false)}
        onDone={(n) => {
          setNotice(n);
          setForgot(false);
        }}
      />
    );
  if (!session)
    return (
      <LoginPage
        onForgot={() => setForgot(true)}
        notice={notice}
        onLoggedIn={(s) => {
          setNotice(null);
          setView('room');
          setSession(s);
        }}
      />
    );
  return (
    <div className="shell">
      {/* Trang Phòng luôn được giữ lại: sang Thư viện hay Cài đặt không làm mất đồng hồ quay */}
      <div className="page" hidden={view !== 'room'}>
        <RoomPage session={session} visible={view === 'room'} onNavigate={setView} />
      </div>
      {view === 'library' && (
        <div className="page">
          <LibraryPage selecting={selecting} setSelecting={setSelecting} onBack={() => setView('room')} />
        </div>
      )}
      {view === 'settings' && (
        <div className="page">
          <SettingsPage session={session} onSession={setSession} onLoggedOut={() => setSession(null)} />
        </div>
      )}
      {view === 'library' && selecting ? null : <TabBar view={view} onChange={setView} />}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
