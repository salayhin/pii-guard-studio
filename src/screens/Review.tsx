import { useMemo, useRef, useState } from 'react';
import { applyMask, TYPE_INFO } from '../engine';
import { Icon, TypeChip, useFormat } from '../components/common';
import {
  activeProfile, go, reviewAddManual, reviewApply, reviewRemoveManual, reviewSetThreshold, reviewToggle,
  setFake, useApp, useT,
} from '../store/store';

export function Review() {
  const t = useT();
  const f = useFormat();
  const lang = useApp((s) => s.settings.uiLang);
  const threshold = useApp((s) => s.settings.threshold);
  const fake = useApp((s) => s.settings.fake);
  const mode = useApp((s) => s.settings.mode);
  const profiles = useApp((s) => s.profiles);
  const activeId = useApp((s) => s.settings.activeProfileId);
  const c = useApp((s) => s.current);
  const docRef = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<[number, number] | null>(null);

  const profile = useMemo(() => activeProfile(), [profiles, activeId]); // eslint-disable-line react-hooks/exhaustive-deps
  const preview = useMemo(
    () => (c.scannedText ? applyMask(c.text, c.detections, { mode, uiLang: lang, profile, fake }) : null),
    [c.text, c.scannedText, c.detections, mode, lang, profile, fake],
  );
  const repById = useMemo(() => {
    const m: Record<string, string> = {};
    preview?.parts.forEach((p) => { if (p.det) m[p.det.id] = p.masked!; });
    return m;
  }, [preview]);

  if (!c.scannedText || c.scannedText !== c.text) {
    return (
      <>
        <header className="page-head"><div><h1>{t('rv_title')}</h1><p className="sub">{t('rv_sub')}</p></div></header>
        <div className="card empty">
          <p>{t('rv_empty')}</p>
          <button className="btn btn-primary" onClick={() => go('workspace')}>{t('nav_workspace')}</button>
        </div>
      </>
    );
  }

  const kept = c.detections.filter((d) => d.kept).length;

  const onMouseUp = () => {
    const s = window.getSelection();
    const root = docRef.current;
    if (!s || s.rangeCount === 0 || !root || s.isCollapsed) { setSel(null); return; }
    const r = s.getRangeAt(0);
    if (!root.contains(r.commonAncestorContainer)) { setSel(null); return; }
    const pre = document.createRange();
    pre.selectNodeContents(root);
    pre.setEnd(r.startContainer, r.startOffset);
    const start = pre.toString().length;
    const end = start + r.toString().length;
    // Trim whitespace at the edges of the selection.
    let a = start, b = end;
    while (a < b && /\s/.test(c.text[a])) a++;
    while (b > a && /\s/.test(c.text[b - 1])) b--;
    setSel(b > a ? [a, b] : null);
  };

  // Render the document as plain text spans so selection offsets match the original text.
  const segs: { text: string; det?: (typeof c.detections)[number] }[] = [];
  let pos = 0;
  for (const d of c.detections) {
    if (d.start < pos) continue;
    if (d.start > pos) segs.push({ text: c.text.slice(pos, d.start) });
    segs.push({ text: c.text.slice(d.start, d.end), det: d });
    pos = d.end;
  }
  if (pos < c.text.length) segs.push({ text: c.text.slice(pos) });

  return (
    <>
      <header className="page-head">
        <div>
          <p className="small muted" style={{ margin: '0 0 4px' }}>{t('nav_workspace')} › {c.at ? f.time(c.at) : ''}</p>
          <h1>{t('rv_title')}</h1>
          <p className="sub">{t('rv_sub')}</p>
        </div>
        <div className="row">
          <button className="btn btn-primary btn-lg" onClick={reviewApply}>{t('rv_apply', { n: kept })}</button>
        </div>
      </header>

      <div className="card row" style={{ padding: '10px 16px', gap: '12px 24px', fontSize: 13 }}>
        <span className="row" style={{ gap: 8 }}><span className="muted">{t('profile')}</span><span className="pill">{profile.name}</span></span>
        <label className="row" style={{ gap: 10 }}>
          <span className="muted">{t('rv_threshold')}</span>
          <input type="range" min={50} max={99} value={Math.round(threshold * 100)} onChange={(e) => reviewSetThreshold(Number(e.target.value) / 100)} style={{ width: 160, accentColor: 'var(--accent)' }} />
          <span className="mono" style={{ width: 36 }}>{Math.round(threshold * 100)}%</span>
        </label>
        <span className="row" style={{ gap: 8 }}>
          <span className="muted">{t('rv_replace')}</span>
          <span className="seg" role="group" aria-label={t('rv_replace')}>
            <button aria-pressed={!fake} onClick={() => setFake(false)}>{t('rv_tokens')}</button>
            <button aria-pressed={fake} onClick={() => setFake(true)}>{t('rv_fake')}</button>
          </span>
        </span>
        <span className="muted" style={{ marginLeft: 'auto' }}>{t('rv_count', { a: kept, b: c.detections.length })}</span>
      </div>

      <div className="cols">
        <section className="card" style={{ flex: '2 1 480px' }} aria-label={t('rv_document')}>
          <div className="card-head">
            <h2>{t('rv_document')}</h2>
            <span className="row small muted" style={{ gap: 14 }}>
              <span className="row" style={{ gap: 6 }}><span style={{ width: 14, height: 10, borderRadius: 3, background: '#DBEAFE', border: '1px solid #1E40AF' }} />{t('rv_will_mask')}</span>
              <span className="row" style={{ gap: 6 }}><span style={{ width: 14, height: 10, borderRadius: 3, border: '1px dashed var(--text-3)' }} />{t('rv_kept')}</span>
            </span>
          </div>
          <div ref={docRef} className="result" style={{ minHeight: 200 }} onMouseUp={onMouseUp} onKeyUp={onMouseUp}>
            {segs.map((s, i) => {
              if (!s.det) return <span key={i}>{s.text}</span>;
              const info = TYPE_INFO[s.det.type];
              return s.det.kept
                ? <span key={i} className="pii" data-tag={fake ? '' : (repById[s.det.id] ?? '').replace(/[[\]［］]/g, '')} style={{ background: info.bg, color: info.fg }}>{s.text}</span>
                : <span key={i} className="pii-kept">{s.text}</span>;
            })}
          </div>
          <div className="note">
            <Icon name="search" />
            <span className="grow">{t('rv_select_hint')}</span>
            <button className="btn btn-sm btn-soft" disabled={!sel} onClick={() => { if (sel) { reviewAddManual(sel[0], sel[1]); setSel(null); window.getSelection()?.removeAllRanges(); } }}>{t('rv_mask_selection')}</button>
          </div>
          <div style={{ borderTop: '1px solid var(--divider)', padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="small muted" style={{ fontWeight: 600 }}>{t('rv_output')}</span>
            <div className="mono" style={{ fontSize: 12.5, lineHeight: 1.8, whiteSpace: 'pre-wrap', background: 'var(--table-head)', borderRadius: 8, padding: '12px 14px' }}>{preview?.masked}</div>
          </div>
        </section>

        <section className="card" style={{ flex: '1 1 340px' }} aria-label={t('rv_detections', { n: c.detections.length })}>
          <div className="card-head">
            <h2>{t('rv_detections', { n: c.detections.length })}</h2>
            <span className="small muted">{t('rv_same_token')}</span>
          </div>
          {c.detections.length === 0 && <p className="empty">—</p>}
          {c.detections.map((d) => {
            const low = d.confidence < threshold;
            return (
              <div key={d.id} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 18px', borderBottom: '1px solid var(--divider)', background: d.kept ? undefined : 'var(--table-head)' }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <TypeChip type={d.type} lang={lang} />
                  <span className="small muted ellipsis" style={{ maxWidth: 220 }}>{d.source}</span>
                </div>
                <div className="row mono" style={{ gap: 6, fontSize: 12.5 }}>
                  <span style={d.kept ? undefined : { textDecoration: 'line-through', color: 'var(--text-2)' }}>{d.text}</span>
                  <span className="muted">→</span>
                  <span style={{ fontWeight: 500, color: 'var(--accent-text)' }}>{d.kept ? repById[d.id] : t('rv_kept_as_is')}</span>
                </div>
                <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
                  <div className="bar-track grow" style={{ height: 6 }}><div className="bar-fill" style={{ width: `${d.confidence * 100}%`, background: low ? '#D97706' : undefined }} /></div>
                  <span className="mono small" style={{ width: 36 }}>{Math.round(d.confidence * 100)}%</span>
                  {d.manual
                    ? <button className="btn btn-sm" style={{ minWidth: 80 }} onClick={() => reviewRemoveManual(d.id)}>{t('rv_remove')}</button>
                    : <button className={'btn btn-sm' + (d.kept ? '' : ' btn-soft')} style={{ minWidth: 80 }} aria-pressed={d.kept} onClick={() => reviewToggle(d.id)}>{d.kept ? t('rv_unmask') : t('rv_mask')}</button>}
                </div>
              </div>
            );
          })}
        </section>
      </div>
    </>
  );
}
