import React, { useEffect, useState } from 'react';
import { api, clearToken, getToken, setToken, subscribeLoading } from './api';
import { subscribeWs } from './ws';
import { IconEye, IconGrid, IconInbox, IconList, IconLogOut, IconSapaLogo, IconSend, IconSliders, IconSunMoon, IconUsers } from './icons';
import { OverviewPage } from './pages/OverviewPage';
import { InboxPage } from './pages/InboxPage';
import { BroadcastPage } from './pages/BroadcastPage';
import { GroupsPage } from './pages/GroupsPage';
import { ReportsPage } from './pages/ReportsPage';
import { UsersPage } from './pages/UsersPage';
import { LogsPage } from './pages/LogsPage';
import { SettingsPage } from './pages/SettingsPage';

type Tab = 'overview' | 'inbox' | 'broadcast' | 'groups' | 'reports' | 'logs' | 'users' | 'settings';
type CurrentUser = { id: number; username: string; fullName: string; role: 'ADMIN' | 'CS' };

export const App: React.FC = () => {
  const [authed, setAuthed] = useState(Boolean(getToken()));
  const [tab, setTab] = useState<Tab>('overview');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => (localStorage.getItem('sapawa_theme') as 'light' | 'dark') || 'light');
  const [waState, setWaState] = useState<string>('DISCONNECTED');
  const [institution, setInstitution] = useState<string>('SapaWA');
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [globalLoading, setGlobalLoading] = useState(false);
  const [unreadInbox, setUnreadInbox] = useState(0);
  const [toastMsg, setToastMsg] = useState<{ title: string; body: string } | null>(null);

  useEffect(() => subscribeLoading((count) => setGlobalLoading(count > 0)), []);

  useEffect(() => {
    if (!authed) return;
    return subscribeWs((ev) => {
      if (ev.event === 'WA_STATUS' && ev.data?.status) {
        setWaState(ev.data.status);
      }
      if (ev.event === 'NEW_MESSAGE') {
        setUnreadInbox((n) => n + 1);
        setToastMsg({
          title: `Pesan baru · ${ev.data?.memberName || ev.data?.phone || 'Kontak'}`,
          body: String(ev.data?.body || '').slice(0, 80)
        });
        window.setTimeout(() => setToastMsg(null), 5000);
      }
    });
  }, [authed]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('sapawa_theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!authed) return;
    api<CurrentUser>('/api/auth/me').then(setCurrentUser).catch(() => {});
    const syncStatus = () => {
      api<{ wa?: { status?: string }; institutionName?: string }>('/api/overview', { silent: true }).then((r) => {
        if (r.wa?.status) setWaState(r.wa.status);
        if (r.institutionName) setInstitution(r.institutionName);
      }).catch(() => {});
    };
    syncStatus();
    const timer = setInterval(syncStatus, 8000);
    return () => clearInterval(timer);
  }, [authed]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await api<{ token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password })
      });
      setToken(res.token);
      setAuthed(true);
    } catch (err: any) {
      setLoginError(err.message);
    } finally {
      setLoggingIn(false);
    }
  };

  if (!authed) {
    return (
      <main className="min-h-screen grid grid-cols-1 lg:grid-cols-12">
        <section
          className="hidden lg:flex lg:col-span-6 flex-col justify-between p-12 text-white"
          style={{ background: 'linear-gradient(155deg, oklch(0.24 0.055 162) 0%, oklch(0.16 0.025 220) 100%)' }}
        >
          <div className="flex items-center gap-3">
            <IconSapaLogo className="w-10 h-10 text-[oklch(0.65_0.14_158)]" />
            <div>
              <div className="text-lg font-bold font-display leading-none">SapaWA</div>
              <div className="text-xs text-white/65 mt-1">WhatsApp Broadcast Gateway</div>
            </div>
          </div>

          <div className="space-y-6 max-w-md">
            <h1 className="text-4xl font-bold leading-tight text-white">
              Broadcast WhatsApp terstruktur dengan kontak, grup, dan lampiran file.
            </h1>
            <p className="text-sm text-white/70 leading-relaxed">
              Kelola daftar kontak dan grup, kirim pesan massal beserta gambar, PDF, atau dokumen dengan antrean anti-ban otomatis.
            </p>
            <div className="grid grid-cols-3 gap-3 pt-2">
              <div className="p-3.5 rounded-xl bg-white/8 border border-white/12">
                <div className="text-xs font-semibold text-white">Broadcast</div>
                <div className="text-[11px] text-white/65 mt-1">Teks &amp; Lampiran</div>
              </div>
              <div className="p-3.5 rounded-xl bg-white/8 border border-white/12">
                <div className="text-xs font-semibold text-white">Kontak &amp; Grup</div>
                <div className="text-[11px] text-white/65 mt-1">Simpan &amp; Import</div>
              </div>
              <div className="p-3.5 rounded-xl bg-white/8 border border-white/12">
                <div className="text-xs font-semibold text-white">Anti-Ban</div>
                <div className="text-[11px] text-white/65 mt-1">Jeda acak &amp; kuota</div>
              </div>
            </div>
          </div>

          <div className="text-xs font-mono-num text-white/50">
            SapaWA Gateway · Standalone Broadcast
          </div>
        </section>

        <section className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10">
          <div className="w-full max-w-sm space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 lg:hidden">
                <IconSapaLogo className="w-9 h-9 text-[var(--accent-10)]" />
                <span className="text-lg font-bold font-display">SapaWA</span>
              </div>
              <button
                type="button"
                onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
                className="btn-ghost px-2.5 py-2 ml-auto"
                title="Ganti tema"
              >
                <IconSunMoon className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <h2 className="text-2xl font-bold">Masuk ke Workspace</h2>
              <p className="text-sm text-[var(--muted-30)]">Gunakan akun admin untuk mengelola broadcast WhatsApp.</p>
            </div>

            <form onSubmit={handleLogin} className="panel-elevated p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[var(--muted-30)] mb-1.5">Username</label>
                <input className="input-ctrl" value={username} onChange={(e) => setUsername(e.target.value)} required />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--muted-30)] mb-1.5">Password</label>
                <div className="relative">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    className="input-ctrl pr-10"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-30)] hover:text-[var(--text-30)] cursor-pointer"
                    title="Tampilkan/sembunyikan password"
                  >
                    <IconEye className="w-4 h-4" />
                  </button>
                </div>
              </div>
              {loginError && <p className="text-xs font-medium text-[var(--danger-10)]">{loginError}</p>}
              <button type="submit" disabled={loggingIn} className="btn-primary w-full py-2.5">
                {loggingIn ? 'Memverifikasi...' : 'Masuk Workspace'}
              </button>
            </form>
          </div>
        </section>
      </main>
    );
  }

  const isAdmin = currentUser?.role !== 'CS';
  const navItems: { id: Tab; label: string; icon: React.ReactNode; adminOnly?: boolean }[] = [
    { id: 'overview', label: 'Overview', icon: <IconGrid /> },
    { id: 'broadcast', label: 'Broadcast', icon: <IconSend /> },
    { id: 'groups', label: 'Kontak & Grup', icon: <IconUsers /> },
    { id: 'inbox', label: 'Inbox Pesan', icon: <IconInbox /> },
    { id: 'reports', label: 'Laporan', icon: <IconList /> },
    { id: 'logs', label: 'Log Pesan', icon: <IconList /> },
    { id: 'users', label: 'Manajemen User', icon: <IconSliders />, adminOnly: true },
    { id: 'settings', label: 'Pengaturan', icon: <IconSliders />, adminOnly: true }
  ].filter((item) => isAdmin || !item.adminOnly);

  const activeLabel = navItems.find((n) => n.id === tab)?.label || 'Overview';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {globalLoading && <div className="global-loader-bar" aria-label="Memuat" />}
      <aside className="lg:w-64 shrink-0 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto border-b lg:border-b-0 lg:border-r border-[var(--border-30)] bg-[var(--card-30)] flex flex-col justify-between">
        <div className="p-4 lg:p-5 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <IconSapaLogo className="w-9 h-9 text-[var(--accent-10)]" />
              <div>
                <div className="text-base font-bold font-display leading-none">SapaWA</div>
                <div className="text-[11px] text-[var(--muted-30)] mt-1 truncate max-w-[140px]">{institution}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              className="btn-ghost px-2 py-2 lg:hidden"
              title="Ganti tema"
            >
              <IconSunMoon className="w-4 h-4" />
            </button>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    if (item.id === 'inbox') setUnreadInbox(0);
                  }}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-10)] font-semibold'
                      : 'text-[var(--muted-30)] hover:bg-[var(--surface-30)] hover:text-[var(--text-30)]'
                  }`}
                >
                  {item.icon}
                  <span className="flex-1 text-left">{item.label}</span>
                  {item.id === 'inbox' && unreadInbox > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--accent-10)] text-white text-[10px] font-mono-num font-bold">
                      {unreadInbox}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:block p-4 border-t border-[var(--border-30)] space-y-3">
          <div className="p-3 rounded-lg bg-[var(--surface-30)] flex items-center justify-between text-xs">
            <span className="text-[var(--muted-30)]">Status WA</span>
            <span className={`font-mono-num font-semibold ${waState === 'CONNECTED' ? 'text-[var(--accent-10)]' : 'text-[var(--warn-10)]'}`}>
              {waState}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              className="btn-ghost px-2.5 py-2"
              title="Ganti tema terang/gelap"
            >
              <IconSunMoon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                clearToken();
                setAuthed(false);
              }}
              className="btn-ghost flex-1 justify-center text-xs"
            >
              <IconLogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-10 h-14 border-b border-[var(--border-30)] bg-[var(--card-30)]/90 backdrop-blur-sm px-5 lg:px-8 flex items-center justify-between">
          <h1 className="text-base font-semibold">{activeLabel}</h1>
          <div className="flex items-center gap-3 text-xs font-mono-num text-[var(--muted-30)]">
            <span>{institution}</span>
            <button
              type="button"
              onClick={() => {
                clearToken();
                setAuthed(false);
              }}
              className="lg:hidden btn-ghost px-2.5 py-1.5 text-xs"
            >
              Keluar
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 w-full">
          {toastMsg && (
            <div className="fixed bottom-4 right-4 z-50 panel p-3.5 max-w-xs border-[var(--accent-10)] shadow-lg">
              <div className="text-xs font-semibold text-[var(--accent-10)]">{toastMsg.title}</div>
              <div className="text-xs text-[var(--muted-30)] mt-0.5 truncate">{toastMsg.body}</div>
            </div>
          )}
          {tab === 'overview' && <OverviewPage />}
          {tab === 'inbox' && <InboxPage currentUsername={currentUser?.username} />}
          {tab === 'broadcast' && <BroadcastPage />}
          {tab === 'groups' && <GroupsPage />}
          {tab === 'reports' && <ReportsPage />}
          {tab === 'logs' && <LogsPage />}
          {tab === 'users' && <UsersPage />}
          {tab === 'settings' && <SettingsPage />}
        </main>
      </div>
    </div>
  );
};
