import { useMemo, useState } from 'react';
import { Icon, useFormat, useLangLabel } from '../components/common';
import { clearHistory, openScan, useApp, useT } from '../store/store';

const PAGE = 15;

export function History() {
  const t = useT();
  const f = useFormat();
  const langLabel = useLangLabel();
  const scans = useApp((s) => s.scans);
  const profiles = useApp((s) => s.profiles);
  const [q, setQ] = useState('');
  const [lang, setLang] = useState('all');
  const [prof, setProf] = useState('all');
  const [page, setPage] = useState(0);

  const shown = useMemo(() => scans.filter((r) =>
    (lang === 'all' || r.lang === lang) &&
    (prof === 'all' || r.profileId === prof) &&
    (!q || r.masked.toLowerCase().includes(q.toLowerCase()))), [scans, q, lang, prof]);
  const pageRows = shown.slice(page * PAGE, page * PAGE + PAGE);
  const style = (r: (typeof scans)[number]) => (r.fake ? t('style_fake') : r.mode === 'label' ? t('style_label') : r.mode === 'full' ? t('style_full') : t('style_partial'));

  return (
    <>
      <header className="page-head">
        <div>
          <h1>{t('nav_history')}</h1>
          <p className="sub">{t('hist_sub')}</p>
        </div>
        <button className="btn btn-lg btn-ghost-danger" disabled={!scans.length} onClick={() => { if (confirm(t('confirm_clear_history'))) clearHistory(); }}>{t('clear_history')}</button>
      </header>

      <div className="card row" style={{ padding: '10px 12px' }} role="search">
        <label className="row grow" style={{ gap: 8, flex: '1 1 240px', border: '1px solid var(--input-border)', borderRadius: 8, padding: '0 10px', height: 36 }}>
          <Icon name="search" size={15} /><span className="sr-only">{t('search')}</span>
          <input className="grow" style={{ border: 0, outline: 'none', background: 'transparent', height: 34 }} placeholder={t('search')} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        </label>
        <select aria-label={t('col_lang')} value={lang} onChange={(e) => { setLang(e.target.value); setPage(0); }}>
          <option value="all">{t('all_languages')}</option>
          <option value="en">{t('lang_en')}</option><option value="ja">{t('lang_ja')}</option><option value="mix">{t('lang_mix')}</option>
        </select>
        <select aria-label={t('col_profile')} value={prof} onChange={(e) => { setProf(e.target.value); setPage(0); }}>
          <option value="all">{t('all_profiles')}</option>
          {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>

      <section className="card table-wrap">
        <table className="data">
          <thead><tr>
            <th scope="col" style={{ width: '12%' }}>{t('col_time')}</th>
            <th scope="col" style={{ width: '9%' }}>{t('col_lang')}</th>
            <th scope="col" style={{ width: '33%' }}>{t('col_preview')}</th>
            <th scope="col" style={{ width: '9%' }}>{t('col_chars')}</th>
            <th scope="col" style={{ width: '8%' }}>{t('col_entities')}</th>
            <th scope="col" style={{ width: '10%' }}>{t('col_style')}</th>
            <th scope="col" style={{ width: '10%' }}>{t('col_duration')}</th>
            <th scope="col" style={{ width: '9%' }}><span className="sr-only">{t('open')}</span></th>
          </tr></thead>
          <tbody>
            {pageRows.map((r) => (
              <tr key={r.id}>
                <td><div style={{ display: 'flex', flexDirection: 'column' }}><span className="mono" style={{ fontWeight: 500 }}>{f.time(r.at)}</span><span className="small muted">{f.date(r.at)}</span></div></td>
                <td><span className="tag">{langLabel(r.lang)}</span></td>
                <td><div className="mono ellipsis muted" style={{ maxWidth: 440, fontSize: 12.5 }}>{r.masked.replace(/\s+/g, ' ')}</div><div className="small muted">{r.profileName} · {t(r.source === 'clipboard' ? 'src_clipboard' : r.source === 'file' ? 'src_file' : 'src_workspace')}</div></td>
                <td className="mono">{f.num(r.chars)}</td>
                <td><span className="pill">{r.total}</span></td>
                <td className="muted">{style(r)}</td>
                <td className="mono muted">{f.ms(r.ms)}</td>
                <td><button className="btn btn-sm" onClick={() => openScan(r.id)}>{t('open')}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="empty">{t('no_scans')}</p>}
        {shown.length > PAGE && (
          <div className="row" style={{ justifyContent: 'space-between', padding: '10px 14px', borderTop: '1px solid var(--divider)' }}>
            <span className="small muted">{t('showing', { a: pageRows.length, b: shown.length })}</span>
            <span className="row" style={{ gap: 6 }}>
              <button className="btn btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('prev')}</button>
              <button className="btn btn-sm" disabled={(page + 1) * PAGE >= shown.length} onClick={() => setPage(page + 1)}>{t('next')}</button>
            </span>
          </div>
        )}
      </section>
    </>
  );
}
