import { useMemo, useState } from 'react';
import { Icon, useFormat } from '../components/common';
import { ByType, MaskControls, ResultCard } from '../components/ScanResult';
import { clearCurrent, FILE_MAX_TEXT, FILE_TYPES_TEXT, getState, openFile, saveMaskedFile, useApp, useT } from '../store/store';

export function Files() {
  const t = useT();
  const f = useFormat();
  const file = useApp((s) => s.file);
  const c = useApp((s) => s.current);
  const busy = useApp((s) => s.modelBusy);
  const [refused, setRefused] = useState<string | null>(null);
  const res = c.result;

  const lines = useMemo(() => (c.text ? c.text.split('\n').length - (c.text.endsWith('\n') ? 1 : 0) : 0), [c.text]);

  const open = async () => {
    const before = getState().file;
    const reason = await openFile();
    if (reason || getState().file !== before) setRefused(reason); // a cancelled pick keeps the last reason
  };
  const clear = () => { clearCurrent(); setRefused(null); };
  const fileSize = (n: number) => (n < 1024 * 1024 ? `${f.num(Math.ceil(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

  return (
    <>
      <header className="page-head">
        <div>
          <h1>{t('files_title')}</h1>
          <p className="sub">{t('files_sub')}</p>
        </div>
        <MaskControls />
      </header>

      <div className="cols">
        <section className="card" style={{ flex: '1 1 320px' }} aria-labelledby="rules-h">
          <div className="card-head"><h2 id="rules-h">{t('files_rules')}</h2></div>
          <ul style={{ margin: '0 18px 16px', paddingLeft: 18, lineHeight: 1.8, fontSize: 14 }}>
            <li>{t('files_types', { list: FILE_TYPES_TEXT })}</li>
            <li>{t('files_size', { max: FILE_MAX_TEXT })}</li>
            <li>{t('files_enc')}</li>
            <li>{t('files_not_yet')}</li>
            <li>{t('files_csv')}</li>
            <li>{t('files_out')}</li>
          </ul>
          <div className="note"><Icon name="lock" size={15} />{t('files_local')}</div>
        </section>

        <section className="card" style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column' }}>
          <button
            onClick={open} disabled={busy}
            style={{ flex: 1, minHeight: 160, margin: 18, border: '2px dashed var(--input-border)', borderRadius: 12, background: 'var(--table-head)', color: 'var(--text)', font: 'inherit', cursor: busy ? 'default' : 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}
          >
            <strong style={{ fontSize: 16 }}>{t('open_file')}</strong>
            <span className="small muted">{t('files_pick_hint')}</span>
          </button>
          {refused && <div className="notice notice-danger" role="alert" style={{ margin: '0 18px 18px' }}><Icon name="warn" size={15} />{refused}</div>}
        </section>
      </div>

      {file && (
        <>
          <section className="card" aria-label={t('files_card')}>
            <div className="card-row" style={{ flexWrap: 'wrap', fontSize: 13 }}>
              <strong className="mono" style={{ flex: '1 1 200px' }}>{file.name}.{file.ext}</strong>
              <span className="muted">{t('file_size')}: {fileSize(file.size)}</span>
              <span className="muted">{t('file_lines')}: {f.num(lines)}</span>
              <span className="muted">{t('file_encoding')}: {file.encoding}</span>
              <button className="btn btn-sm" onClick={clear}>{t('clear')}</button>
            </div>
          </section>

          <div className="cols">
            <ResultCard actions={<button className="btn" onClick={saveMaskedFile} disabled={!res}>{t('save_masked_file')}</button>} />
          </div>

          <section className="kpis" aria-label="Scan summary">
            <div className="kpi"><span className="kpi-label">{t('entities_found')}</span><span className="kpi-value">{res?.total ?? 0}</span></div>
            <ByType />
          </section>
        </>
      )}
    </>
  );
}
