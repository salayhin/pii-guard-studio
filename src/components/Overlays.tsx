import { useMemo, useState } from 'react';
import type { MsgKey } from '../lib/i18n';
import { modKey } from '../lib/platform';
import {
  copyMasked, go, lockNow, maskClipboard, maskCurrent, setPalette, tryUnlock, updateSettings, useApp, useT,
  getState, type Screen,
} from '../store/store';
import { Icon } from './common';

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((x) => <div key={x.id} className={'toast ' + (x.kind === 'err' ? 'err' : '')}>{x.text}</div>)}
    </div>
  );
}

export function LockScreen() {
  const t = useT();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const ok = await tryUnlock(pw);
    setBusy(false);
    setErr(!ok);
    if (!ok) setPw('');
  };
  return (
    <div className="lock">
      <form className="lock-card" onSubmit={submit}>
        <div style={{ margin: '0 auto', width: 52, height: 52, borderRadius: 14, background: 'var(--accent)', color: '#fff', display: 'grid', placeItems: 'center' }}><Icon name="lock" size={26} /></div>
        <h1 style={{ fontSize: 20 }}>{t('locked_title')}</h1>
        <p className="muted" style={{ margin: 0 }}>{t('locked_sub')}</p>
        <label className="sr-only" htmlFor="lockpw">{t('password')}</label>
        <input id="lockpw" className="input" type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} style={{ height: 44 }} />
        {err && <span className="error">{t('wrong_password')}</span>}
        <button className="btn btn-primary btn-lg" disabled={busy || !pw} style={{ justifyContent: 'center' }}>{t('unlock')}</button>
      </form>
    </div>
  );
}

interface Cmd { label: string; hint?: string; run: () => void }

export function CommandPalette() {
  const t = useT();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const lockMode = useApp((s) => s.settings.lock.mode);
  const lang = useApp((s) => s.settings.uiLang);
  const cmds = useMemo<Cmd[]>(() => {
    const screens: [Screen, MsgKey][] = [['workspace', 'nav_workspace'], ['files', 'nav_files'], ['dashboard', 'nav_dashboard'], ['review', 'nav_review'], ['history', 'nav_history'], ['rules', 'nav_rules'], ['audit', 'nav_audit'], ['settings', 'nav_settings']];
    const list: Cmd[] = screens.map(([id, key]) => ({ label: t(key), hint: '→', run: () => go(id) }));
    list.push({ label: t('mask_btn'), hint: `${modKey} ↵`, run: () => { go(getState().owner); maskCurrent(); } });
    list.push({ label: t('copy_masked'), hint: `${modKey} ⇧ C`, run: () => { void copyMasked(); } });
    list.push({ label: t('hk_clip'), hint: `${modKey} ⇧ M`, run: () => { void maskClipboard(); } });
    list.push({ label: `${t('app_language')}: ${lang === 'en' ? '日本語' : 'English'}`, hint: `${modKey} ⇧ L`, run: () => updateSettings({ uiLang: lang === 'en' ? 'ja' : 'en' }) });
    list.push({ label: `${t('theme')}: ${t('theme_dark')} / ${t('theme_light')}`, run: () => updateSettings({ theme: getState().settings.theme === 'dark' ? 'light' : 'dark' }) });
    if (lockMode === 'password') list.push({ label: t('lock_now'), run: lockNow });
    return list;
  }, [t, lang, lockMode]);
  const shown = cmds.filter((c) => c.label.toLowerCase().includes(q.toLowerCase()));
  const run = (c?: Cmd) => { if (!c) return; setPalette(false); c.run(); };
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setPalette(false); }}>
      <div className="modal palette" role="dialog" aria-modal="true" aria-label={t('hk_palette')}>
        <input
          autoFocus placeholder={t('palette_ph')} value={q} aria-label={t('palette_ph')}
          onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, shown.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            if (e.key === 'Enter') run(shown[sel]);
            if (e.key === 'Escape') setPalette(false);
          }}
        />
        <ul role="listbox">
          {shown.map((c, i) => (
            <li key={c.label}><button role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => run(c)}><span>{c.label}</span><span className="muted small">{c.hint}</span></button></li>
          ))}
        </ul>
      </div>
    </div>
  );
}
