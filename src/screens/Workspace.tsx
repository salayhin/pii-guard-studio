import { useEffect, useState } from 'react';
import { Icon, useFormat, useLangLabel } from '../components/common';
import { ByType, MaskControls, ResultCard } from '../components/ScanResult';
import { clearCurrent, copyMasked, go, openScan, previewCurrent, setText, updateSettings, useApp, useT } from '../store/store';

export function Workspace() {
  const t = useT();
  const f = useFormat();
  const langLabel = useLangLabel();
  const lang = useApp((s) => s.settings.uiLang);
  const c = useApp((s) => s.current);
  const busy = useApp((s) => s.modelBusy);
  const scans = useApp((s) => s.scans);
  const [copied, setCopied] = useState(false);

  const res = c.result;
  useEffect(() => {
    const id = setTimeout(previewCurrent, 250);
    return () => clearTimeout(id);
  }, [c.text]);
  const recent = scans.slice(0, 5);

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
        <MaskControls />
      </header>

      <div className="cols">
        <section className="card" style={{ flex: '1 1 420px', display: 'flex', flexDirection: 'column' }}>
          <div className="card-head">
            <label htmlFor="src"><h2>{t('original')}</h2></label>
            <div className="row" style={{ gap: 6 }}>
              <span className="small muted">{f.num(c.text.length)} {t('characters')}</span>
              <button className="btn btn-sm" onClick={clearCurrent}>{t('clear')}</button>
            </div>
          </div>
          <textarea id="src" className="editor" value={c.text} placeholder={t('placeholder')} onChange={(e) => setText(e.target.value)} readOnly={busy} spellCheck={false} />
        </section>

        <ResultCard actions={<button className="btn" onClick={copy} disabled={!res && !c.maskedOnly}><Icon name="copy" size={15} />{copied ? t('copied') : t('copy_masked')}</button>} />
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
        <ByType />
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
