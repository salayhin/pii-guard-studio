import { useMemo, useState, type ReactNode } from 'react';
import { ALL_TYPES, TYPE_INFO } from '../engine';
import { go, maskCurrent, modelStale, setActiveProfile, useApp, useT } from '../store/store';
import { Icon, MaskStyleSelect, useLangLabel } from './common';

/** The in-progress Scan's result: Highlighted / Masked tabs, Model notices. Shared by the Workspace and Files pages. */
export function ResultCard({ actions }: { actions: ReactNode }) {
  const t = useT();
  const langLabel = useLangLabel();
  const lang = useApp((s) => s.settings.uiLang);
  const c = useApp((s) => s.current);
  const stale = useApp(modelStale);
  const [tab, setTab] = useState<'hl' | 'mk'>('hl');
  const res = c.result;

  return (
    <section className="card" style={{ flex: '1 1 420px', display: 'flex', flexDirection: 'column' }}>
      <div className="card-head">
        <div className="seg" role="tablist" aria-label="Result">
          <button role="tab" aria-selected={tab === 'hl'} onClick={() => setTab('hl')}>{t('highlighted')}</button>
          <button role="tab" aria-selected={tab === 'mk'} onClick={() => setTab('mk')}>{t('masked')}</button>
        </div>
        <div className="row">
          {c.lang && <span className="pill">{t('detected')}: {langLabel(c.lang)}</span>}
          {res && c.scannedText && <button className="btn btn-sm" onClick={() => go('review')}>{t('review_btn')}</button>}
          {actions}
        </div>
      </div>
      {res && c.modelFailed && <div className="notice notice-danger" role="alert"><Icon name="warn" size={15} />{t('t_model_failed', { e: c.modelFailed })}</div>}
      {stale && <div className="notice notice-warn" role="status"><Icon name="warn" size={15} />{t('model_stale')}</div>}
      <div className="result" aria-live="polite">
        {c.maskedOnly ? (
          <>
            <div className="note" style={{ margin: '0 0 12px' }}>{t('not_stored')}</div>
            {c.maskedOnly}
          </>
        ) : !res ? (
          <span className="muted" style={{ fontFamily: 'var(--font)' }}>{t('empty_result')}</span>
        ) : (
          res.parts.map((p, i) => {
            if (!p.det) return <span key={i}>{p.text}</span>;
            if (tab === 'mk') return <span key={i} className="pii-masked">{p.masked}</span>;
            const info = TYPE_INFO[p.det.type];
            return <span key={i} className="pii" title={`${info[lang]} · ${Math.round(p.det.confidence * 100)}%`} style={{ background: info.bg, color: info.fg }}>{p.text}</span>;
          })
        )}
      </div>
    </section>
  );
}

/** Counts of what the in-progress Scan found, by type. */
export function ByType() {
  const t = useT();
  const lang = useApp((s) => s.settings.uiLang);
  const res = useApp((s) => s.current.result);
  const legend = useMemo(() => ALL_TYPES.filter((ty) => ty !== 'CUSTOM' || res?.counts.CUSTOM).map((ty) => ({ ty, n: res?.counts[ty] ?? 0 })), [res]);
  return (
    <div className="kpi" style={{ flex: '3 1 380px' }}>
      <span className="kpi-label">{t('by_type')}</span>
      <div className="row" style={{ gap: 6, marginTop: 6 }}>
        {legend.map(({ ty, n }) => (
          <span key={ty} className="chip" style={{ background: TYPE_INFO[ty].bg, color: TYPE_INFO[ty].fg, opacity: n ? 1 : 0.5 }}>{TYPE_INFO[ty][lang]} · {n}</span>
        ))}
      </div>
    </div>
  );
}

/** Profile, Mask style and the Mask button for the page shown. Shared by the Workspace and Files pages. */
export function MaskControls() {
  const t = useT();
  const profiles = useApp((s) => s.profiles);
  const activeId = useApp((s) => s.settings.activeProfileId);
  const busy = useApp((s) => s.modelBusy);
  const hasText = useApp((s) => !!s.current.text.trim());
  return (
    <div className="row">
      <label className="small muted" htmlFor="profile">{t('profile')}</label>
      <select id="profile" value={activeId} onChange={(e) => setActiveProfile(e.target.value)} disabled={busy}>
        {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <label className="small muted" htmlFor="mode">{t('mask_style')}</label>
      <MaskStyleSelect id="mode" />
      <button className="btn btn-primary btn-lg" onClick={() => maskCurrent()} disabled={!hasText || busy} aria-busy={busy}>
        <Icon name="shield" />{busy ? t('mask_busy') : t('mask_btn')}
      </button>
    </div>
  );
}
