import { useEffect, useState } from 'react';
import { CommandPalette, LockScreen, Toasts } from './components/Overlays';
import { Sidebar } from './components/Sidebar';
import { onTrayMaskClipboard, registerClipboardHotkey } from './lib/platform';
import { Audit } from './screens/Audit';
import { Dashboard } from './screens/Dashboard';
import { History } from './screens/History';
import { Review } from './screens/Review';
import { Rules } from './screens/Rules';
import { Settings } from './screens/Settings';
import { Workspace } from './screens/Workspace';
import { Files } from './screens/Files';
import {
  copyMasked, getState, lockNow, maskClipboard, maskCurrent, setPalette, updateSettings, useApp,
} from './store/store';

export default function App() {
  const ready = useApp((s) => s.ready);
  const screen = useApp((s) => s.screen);
  const locked = useApp((s) => s.locked);
  const palette = useApp((s) => s.paletteOpen);
  const theme = useApp((s) => s.settings.theme);
  const lang = useApp((s) => s.settings.uiLang);
  const lockMode = useApp((s) => s.settings.lock.mode);
  const idleMinutes = useApp((s) => s.settings.lock.idleMinutes);
  const [hidden, setHidden] = useState(false);

  // Theme and document language
  useEffect(() => {
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || getState().locked) return;
      const k = e.key.toLowerCase();
      if (k === 'k') { e.preventDefault(); setPalette(!getState().paletteOpen); }
      else if (k === 'enter') { e.preventDefault(); maskCurrent(); }
      else if (e.shiftKey && k === 'c') { e.preventDefault(); void copyMasked(); }
      else if (e.shiftKey && k === 'l') { e.preventDefault(); updateSettings({ uiLang: getState().settings.uiLang === 'en' ? 'ja' : 'en' }); }
      else if (e.shiftKey && k === 'm') { e.preventDefault(); void maskClipboard(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Global clipboard hotkey + tray menu (desktop app)
  useEffect(() => {
    if (!ready) return;
    const offs: (() => void)[] = [];
    registerClipboardHotkey(() => { void maskClipboard(); }).then((off) => offs.push(off)).catch((e) => console.warn('hotkey', e));
    onTrayMaskClipboard(() => { void maskClipboard(); }).then((off) => offs.push(off)).catch(() => {});
    return () => offs.forEach((f) => f());
  }, [ready]);

  // Idle lock and privacy blur when hidden
  useEffect(() => {
    if (lockMode !== 'password') return;
    let timer = setTimeout(lockNow, idleMinutes * 60_000);
    const reset = () => { clearTimeout(timer); timer = setTimeout(lockNow, idleMinutes * 60_000); };
    const evs = ['mousemove', 'keydown', 'mousedown', 'wheel'];
    evs.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    const vis = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', vis);
    return () => { clearTimeout(timer); evs.forEach((ev) => window.removeEventListener(ev, reset)); document.removeEventListener('visibilitychange', vis); };
  }, [lockMode, idleMinutes]);

  if (!ready) return null;
  return (
    <div className={'app' + (hidden && lockMode === 'password' ? ' privacy-blur' : '')}>
      {/* Not rendered while locked, so nothing behind the lock screen can be reached with Tab. */}
      {!locked && <>
        <Sidebar />
        <main>
          {screen === 'workspace' && <Workspace />}
          {screen === 'files' && <Files />}
          {screen === 'history' && <History />}
          {screen === 'review' && <Review />}
          {screen === 'rules' && <Rules />}
          {screen === 'audit' && <Audit />}
          {screen === 'dashboard' && <Dashboard />}
          {screen === 'settings' && <Settings />}
        </main>
      </>}
      {palette && !locked && <CommandPalette />}
      {locked && <LockScreen />}
      <Toasts />
    </div>
  );
}
