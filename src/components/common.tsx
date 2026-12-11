import { useEffect, useRef, type ReactNode } from 'react';
import { TYPE_INFO, type PiiType, type TextLang, type UiLang } from '../engine';
import { locale } from '../lib/i18n';
import { systemTimeZone, zoneAbbr } from '../lib/time';
import { setMaskStyle, useApp, useT } from '../store/store';

export function Icon({ name, size = 16 }: { name: 'shield' | 'check' | 'copy' | 'clock' | 'search' | 'warn' | 'lock' | 'x'; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (name) {
    case 'shield': return <svg {...p}><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z" /><path d="M9 12l2 2 4-4" /></svg>;
    case 'check': return <svg {...p}><path d="M5 12l4 4 10-10" /></svg>;
    case 'copy': return <svg {...p}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>;
    case 'clock': return <svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
    case 'search': return <svg {...p}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>;
    case 'warn': return <svg {...p}><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>;
    case 'lock': return <svg {...p}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>;
    case 'x': return <svg {...p}><path d="M6 6l12 12M18 6L6 18" /></svg>;
  }
}

/** How masked items look. Fake data is one of the choices, so the menu never silently stops applying. */
export function MaskStyleSelect({ id }: { id: string }) {
  const t = useT();
  const value = useApp((s) => (s.settings.fake ? 'fake' : s.settings.mode));
  return (
    <select id={id} value={value} onChange={(e) => setMaskStyle(e.target.value as Parameters<typeof setMaskStyle>[0])}>
      <option value="label">{t('mode_label')}</option>
      <option value="full">{t('mode_full')}</option>
      <option value="partial">{t('mode_partial')}</option>
      <option value="fake">{t('mode_fake')}</option>
    </select>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" disabled={disabled} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

export function TypeChip({ type, lang, children }: { type: PiiType; lang: UiLang; children?: ReactNode }) {
  const info = TYPE_INFO[type];
  return <span className="chip" style={{ background: info.bg, color: info.fg, height: 24, fontSize: 11.5 }}>{children ?? info[lang]}</span>;
}

export function Modal({ title, children, footer, onClose }: { title: string; children: ReactNode; footer?: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('input, textarea, button')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="modal-head">{title}</div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function useLangLabel() {
  const t = useT();
  return (l: TextLang) => (l === 'en' ? t('lang_en') : l === 'ja' ? t('lang_ja') : t('lang_mix'));
}

export function useFormat() {
  const lang = useApp((s) => s.settings.uiLang);
  const hour12 = useApp((s) => s.settings.hour12);
  const timeZone = useApp((s) => s.settings.timeZone) || undefined; // undefined: the system's
  const loc = locale(lang);
  return {
    time: (ms: number) => new Date(ms).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12, timeZone }),
    date: (ms: number) => new Date(ms).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric', timeZone }),
    longDate: (ms: number) => new Date(ms).toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone }),
    zone: (ms: number) => zoneAbbr(timeZone ?? systemTimeZone(), new Date(ms)),
    num: (n: number) => n.toLocaleString(loc),
    ms: (n: number) => n.toFixed(2) + ' ms',
  };
}
