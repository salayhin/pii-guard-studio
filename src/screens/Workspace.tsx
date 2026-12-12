import { useEffect, useMemo, useState } from 'react';
import { ALL_TYPES, TYPE_INFO } from '../engine';
import { Icon, MaskStyleSelect, useFormat, useLangLabel } from '../components/common';
import {
  clearCurrent, copyMasked, go, maskCurrent, modelStale, openFile, openScan, previewCurrent, saveMaskedFile, setActiveProfile, setText,
  updateSettings, useApp, useT,
} from '../store/store';

export function Workspace() {
  const t = useT();
  const f = useFormat();
  const langLabel = useLangLabel();
  const lang = useApp((s) => s.settings.uiLang);
  const profiles = useApp((s) => s.profiles);
  const activeId = useApp((s) => s.settings.activeProfileId);
  const c = useApp((s) => s.current);
  const busy = useApp((s) => s.modelBusy);
  const stale = useApp(modelStale);
  const scans = useApp((s) => s.scans);
  const [tab, setTab] = useState<'hl' | 'mk'>('hl');
  const [copied, setCopied] = useState(false);

  const res = c.result;
  useEffect(() => {
    const id = setTimeout(previewCurrent, 250);
    return () => clearTimeout(id);
  }, [c.text]);
  const recent = scans.slice(0, 5);
  const legend = useMemo(() => ALL_TYPES.filter((ty) => ty !== 'CUSTOM' || res?.counts.CUSTOM).map((ty) => ({ ty, n: res?.counts[ty] ?? 0 })), [res]);

  const copy = async () => {
    await copyMasked();
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <>
      <div className="topbar">
        <span className="small muted">{t('ui_language')}</span>
        <span className="seg" role="group" aria-label={t('ui_language')}>
          <button aria-pressed={lang === 'en'} onClick={() => updateSettings({ uiLang: 'en' })}>English</button>
          <button aria-pressed={lang === 'ja'} onClick={() => updateSettings({ uiLang: 'ja' })}>日本語</button>
        </span>
      </div>

      <header className="page-head">
        <div>
          <h1>{t('ws_title')}</h1>
          <p className="sub">{t('ws_sub')}</p>
        </div>
        <div className="row">
          <label className="small muted" htmlFor="profile">{t('profile')}</label>
          <select id="profile" value={activeId} onChange={(e) => setActiveProfile(e.target.value)} disabled={busy}>
            {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <label className="small muted" htmlFor="mode">{t('mask_style')}</label>
          <MaskStyleSelect id="mode" />
          <button className="btn btn-primary btn-lg" onClick={() => maskCurrent()} disabled={!c.text.trim() || busy} aria-busy={busy}>
            <Icon name="shield" />{busy ? t('mask_busy') : t('mask_btn')}
          </button>
        </div>
      </header>

      <div className="cols">
        <section className="card" style={{ flex: '1 1 420px', display: 'flex', flexDirection: 'column' }}>
          <div className="card-head">
            <label htmlFor="src"><h2>{t('original')}</h2></label>
            <div className="row" style={{ gap: 6 }}>
              <span className="small muted">{f.num(c.text.length)} {t('characters')}</span>
              <button className="btn btn-sm" onClick={openFile} disabled={busy}>{t('open_file')}</button>
              <button className="btn btn-sm" onClick={clearCurrent}>{t('clear')}</button>
            </div>
          </div>
          <textarea id="src" className="editor" value={c.text} placeholder={t('placeholder')} onChange={(e) => setText(e.target.value)} readOnly={busy} spellCheck={false} />
        </section>

        <section className="card" style={{ flex: '1 1 420px', display: 'flex', flexDirection: 'column' }}>
          <div className="card-head">
            <div className="seg" role="tablist" aria-label="Result">
              <button role="tab" aria-selected={tab === 'hl'} onClick={() => setTab('hl')}>{t('highlighted')}</button>
              <button role="tab" aria-selected={tab === 'mk'} onClick={() => setTab('mk')}>{t('masked')}</button>
            </div>
            <div className="row">
              {c.lang && <span className="pill">{t('detected')}: {langLabel(c.lang)}</span>}
              {res && c.scannedText && <button className="btn btn-sm" onClick={() => go('review')}>{t('review_btn')}</button>}
              <button className="btn" onClick={copy} disabled={!res && !c.maskedOnly}><Icon name="copy" size={15} />{copied ? t('copied') : t('copy_masked')}</button>
              <button className="btn" onClick={saveMaskedFile} disabled={!res && !c.maskedOnly}>{t('save_masked_file')}</button>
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
      </div>

      <section className="kpis" aria-label="Scan summary">
        <div className="kpi"><span className="kpi-label">{t('entities_found')}</span><span className="kpi-value">{res?.total ?? 0}</span></div>
        <div className="kpi">
          <span className="kpi-label">{t('total_chars')}</span>
          <span className="kpi-value">{f.num(res?.chars ?? 0)}</span>
          <span className="kpi-sub">{f.num(res?.maskedChars ?? 0)} {t('chars_masked')}</span>
        </div>
        <div className="kpi"><span className="kpi-label">{t('proc_time')}</span><span className="kpi-value">{c.ms != null ? f.ms(c.ms) : '—'}</span></div>
        <div className="kpi"><span className="kpi-label">{t('last_scanned')}</span><span className="kpi-value mono">{c.at ? f.time(c.at) : '—'}</span></div>
        <div className="kpi" style={{ flex: '3 1 380px' }}>
          <span className="kpi-label">{t('by_type')}</span>
          <div className="row" style={{ gap: 6, marginTop: 6 }}>
            {legend.map(({ ty, n }) => (
              <span key={ty} className="chip" style={{ background: TYPE_INFO[ty].bg, color: TYPE_INFO[ty].fg, opacity: n ? 1 : 0.5 }}>{TYPE_INFO[ty][lang]} · {n}</span>
            ))}
          </div>
        </div>
      </section>

      <section className="card" aria-label={t('recent')}>
        <div className="card-head">
          <h2 className="row" style={{ gap: 8 }}><Icon name="clock" />{t('recent')}</h2>
          <button className="btn btn-sm" onClick={() => go('history')}>{t('view_all')} ({scans.length})</button>
        </div>
        {recent.length === 0 && <p className="empty">{t('no_scans')}</p>}
        {recent.map((r) => (
          <div key={r.id} className="card-row" style={{ flexWrap: 'wrap', fontSize: 13 }}>
            <span className="mono" style={{ width: 72, fontWeight: 500 }}>{f.time(r.at)}</span>
            <span className="tag">{langLabel(r.lang)}</span>
            <span className="mono ellipsis muted" style={{ flex: '1 1 240px', minWidth: 0, fontSize: 12.5 }}>{r.masked.replace(/\s+/g, ' ')}</span>
            <span className="muted">{f.num(r.chars)} {t('characters')}</span>
            <span className="pill">{r.total} {t('found')}</span>
            <span className="mono muted" style={{ width: 76 }}>{f.ms(r.ms)}</span>
            <button className="btn btn-sm" onClick={() => openScan(r.id)}>{t('open')}</button>
          </div>
        ))}
      </section>
    </>
  );
}
