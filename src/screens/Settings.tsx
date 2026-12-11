import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ALL_REGIONS, type Region } from '../engine';
import { Icon, Modal, Switch, useFormat } from '../components/common';
import { isDesktop, modKey, platformName, saveFile, writeClipboard } from '../lib/platform';
import { allTimeZones, systemTimeZone } from '../lib/time';
import {
  audit, checkVaultPassword, deleteAllData, getState, lockNow, restoreFromVault, setLockPassword, setVaultPassword, toast,
  updateSettings, useApp, useT, verifyAudit, type AutoDelete,
} from '../store/store';

const SITE = 'salayhin.github.io/pii-guard-studio';
const SOURCE = 'github.com/salayhin/pii-guard-studio';
const DETECTION = 'Rules engine v1 · GLiNER multi v2.1 (int8) · ONNX Runtime 1.32 · TinySegmenter';

/** Settings → About: what a support request needs, copyable in one click. */
function About() {
  const t = useT();
  const [platform, setPlatform] = useState('…');
  useEffect(() => { platformName().then(setPlatform, () => setPlatform('unknown')); }, []);
  const rows: [string, string][] = [
    [t('app_version'), __APP_VERSION__],
    [t('about_build'), `${__APP_COMMIT__} · ${__APP_BUILT__}`],
    [t('about_platform'), platform],
    [t('engine'), DETECTION],
    [t('about_website'), SITE],
    [t('about_source'), SOURCE],
  ];
  const copy = () => writeClipboard([`PII Guard Studio ${__APP_VERSION__}`, ...rows.map(([k, v]) => `${k}: ${v}`)].join('\n'))
    .then(() => toast(t('about_copied')), (e) => toast(String(e), 'err'));
  return (
    <section className="card">
      <div className="card-head">
        <h2>{t('about')}</h2>
        <button className="btn btn-sm" onClick={copy}>{t('about_copy')}</button>
      </div>
      <div className="card-row" style={{ gap: 12 }}>
        <div className="brand-mark" style={{ color: '#fff' }}><Icon name="shield" size={20} /></div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <strong>PII Guard Studio <span className="pill">v{__APP_VERSION__}</span></strong>
          <span className="muted" style={{ fontSize: 13 }}>{t('tagline')}</span>
        </div>
      </div>
      {rows.slice(1).map(([k, v]) => (
        <Row key={k} title={k}><span className="muted" style={{ userSelect: 'text', textAlign: 'right', fontSize: 13 }}>{v}</span></Row>
      ))}
      <Row title={t('about_licences')} desc={t('about_licences_d')}><span /></Row>
    </section>
  );
}

function Row({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <div className="card-row" style={{ justifyContent: 'space-between', gap: 16 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        <span style={{ fontWeight: 500 }}>{title}</span>
        {desc && <span className="small muted">{desc}</span>}
      </div>
      <div className="row" style={{ flexShrink: 0, gap: 8 }}>{children}</div>
    </div>
  );
}

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

function PasswordModal({ title, onSubmit, onClose }: { title: string; onSubmit: (pw: string) => Promise<string | null>; onClose: () => void }) {
  const t = useT();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    const e = await onSubmit(pw);
    setBusy(false);
    if (e) setErr(e); else onClose();
  };
  return (
    <Modal title={title} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t('cancel')}</button>
      <button className="btn btn-primary" disabled={busy || pw.length < 6} onClick={submit}>{t('save')}</button>
    </>}>
      <label className="field"><span>{t('new_password')}</span>
        <input className="input" type="password" autoFocus value={pw} onChange={(e) => { setPw(e.target.value); setErr(null); }} onKeyDown={(e) => e.key === 'Enter' && pw.length >= 6 && submit()} />
      </label>
      {err && <p className="error">{err}</p>}
    </Modal>
  );
}

function RestoreModal({ onClose }: { onClose: () => void }) {
  const t = useT();
  const f = useFormat();
  const [pw, setPw] = useState('');
  const [text, setText] = useState('');
  const [out, setOut] = useState<{ text: string; at?: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    if (!(await checkVaultPassword(pw))) { setErr(t('wrong_password')); return; }
    const r = restoreFromVault(text);
    if (!r) { setErr(t('restore_none')); setOut(null); return; }
    setErr(null);
    setOut(r);
    audit('restored', `Restored ${r.hits} tokens from vault`, { entities: r.hits });
  };
  const copy = async () => {
    try { await writeClipboard(out!.text); toast(t('t_copied_plain')); } catch (e) { toast(String(e), 'err'); }
  };
  return (
    <Modal title={t('restore_title')} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t('close')}</button>
      {out && <button className="btn" onClick={copy}>{t('copy')}</button>}
      <button className="btn btn-primary" disabled={!pw || !text} onClick={run}>{t('restore_btn')}</button>
    </>}>
      <label className="field"><span>{t('restore_paste')}</span>
        <textarea className="input mono" rows={5} value={text} onChange={(e) => { setText(e.target.value); setOut(null); }} />
      </label>
      <label className="field"><span>{t('vault_password')}</span>
        <input className="input" type="password" value={pw} onChange={(e) => { setPw(e.target.value); setErr(null); }} />
      </label>
      {err && <p className="error">{err}</p>}
      {out?.at && <p className="small muted" style={{ margin: 0 }}>{t('restore_from', { t: `${f.date(out.at)} ${f.time(out.at)}` })}</p>}
      {out && <pre className="result mono" style={{ whiteSpace: 'pre-wrap', maxHeight: 220, overflow: 'auto', margin: 0 }}>{out.text}</pre>}
    </Modal>
  );
}

export function Settings() {
  const t = useT();
  const s = useApp((st) => st.settings);
  const auditLog = useApp((st) => st.audit);
  const vaultCount = useApp((st) => st.vault.length);
  const [modal, setModal] = useState<null | 'lock' | 'vault' | 'restore' | 'vaultExport'>(null);

  const chainOk = useMemo(() => verifyAudit(auditLog) < 0, [auditLog]);
  const checks: [string, boolean][] = [
    [t('chk_encrypt'), s.encrypt && isDesktop],
    [t('chk_original'), !s.storeOriginal],
    [t('chk_lock'), s.lock.mode === 'password'],
    [t('chk_offline'), true],
    [t('chk_chain'), chainOk],
    [t('chk_autodelete'), s.autoDelete !== 'never'],
  ];
  const passed = checks.filter(([, ok]) => ok).length;
  const level = passed >= 6 ? 'sec_strong' : passed >= 4 ? 'sec_fair' : 'sec_weak';
  const levelColor = passed >= 6 ? 'var(--ok)' : passed >= 4 ? '#B45309' : 'var(--danger)';

  const toggleRegion = (r: Region) => {
    const next = s.regions.includes(r) ? s.regions.filter((x) => x !== r) : [...s.regions, r];
    if (!next.length) return;
    updateSettings({ regions: next }, `Regions → ${next.join(', ')}`);
  };
  const exportVault = async (pw: string) => {
    if (!(await checkVaultPassword(pw))) return t('wrong_password');
    const name = `pii-guard-studio-vault-${new Date().toISOString().slice(0, 10)}.json`;
    if (await saveFile(name, JSON.stringify(getState().vault, null, 2), 'application/json')) {
      toast(t('t_exported', { f: name }));
      audit('exported', `Vault export · ${getState().vault.length} keys`);
    }
    return null;
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1>{t('nav_settings')}</h1>
          <p className="sub">{t('set_sub')}</p>
        </div>
      </header>

      <section className="card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="row" style={{ gap: 10 }}>
          <span style={{ color: levelColor }}><Icon name="shield" size={22} /></span>
          <h2 style={{ margin: 0 }}>{t('sec_status', { s: t(level) })}</h2>
          <span className="small muted" style={{ marginLeft: 'auto' }}>{passed}/{checks.length}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
          {checks.map(([label, ok]) => (
            <span key={label} className="row small" style={{ gap: 8, color: ok ? 'var(--text)' : 'var(--text-2)' }}>
              <span style={{ color: ok ? 'var(--ok)' : 'var(--danger)' }}><Icon name={ok ? 'check' : 'x'} size={14} /></span>{label}
            </span>
          ))}
        </div>
      </section>

      <div className="cols" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 460px', display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <section className="card">
            <div className="card-head"><h2>{t('privacy')}</h2></div>
            <Row title={t('store_original')} desc={t('store_original_d')}>
              <Switch label={t('store_original')} checked={s.storeOriginal} onChange={(v) => updateSettings({ storeOriginal: v }, `Store original text: ${v ? 'on' : 'off'}`)} />
            </Row>
            <Row title={t('encrypt')} desc={isDesktop ? t('encrypt_d') : t('encrypt_d_web')}>
              <Switch label={t('encrypt')} disabled={!isDesktop} checked={s.encrypt && isDesktop} onChange={(v) => updateSettings({ encrypt: v }, `Encryption: ${v ? 'on' : 'off'}`)} />
            </Row>
            <Row title={t('auto_delete')} desc={t('auto_delete_d')}>
              <select aria-label={t('auto_delete')} value={s.autoDelete} onChange={(e) => updateSettings({ autoDelete: e.target.value as AutoDelete }, `Auto-delete → ${e.target.value}`)}>
                {(['24h', '7d', '30d', 'never'] as AutoDelete[]).map((a) => <option key={a} value={a}>{t(`ad_${a}`)}</option>)}
              </select>
            </Row>
            <Row title={t('delete_all')} desc={t('delete_all_d')}>
              <button className="btn btn-ghost-danger btn-sm" onClick={() => { if (confirm(t('confirm_delete_all'))) void deleteAllData(); }}>{t('delete_all_btn')}</button>
            </Row>
          </section>

          <section className="card">
            <div className="card-head"><h2>{t('app_lock')}</h2></div>
            <Row title={t('unlock_with')} desc={t('unlock_d')}>
              <Seg label={t('unlock_with')} value={s.lock.mode} options={[['none', t('lock_none')], ['password', t('lock_password')]]}
                onChange={(m) => {
                  if (m === 'none') updateSettings({ lock: { mode: 'none', idleMinutes: s.lock.idleMinutes } }, 'App lock: off');
                  else if (s.lock.hash) updateSettings({ lock: { ...s.lock, mode: 'password' } }, 'App lock: password');
                  else setModal('lock');
                }} />
            </Row>
            {s.lock.mode === 'password' && <>
              <Row title={t('lock_password')}>
                <button className="btn btn-sm" onClick={() => setModal('lock')}>{t('change_password')}</button>
                <button className="btn btn-sm" onClick={lockNow}><Icon name="lock" size={13} />{t('lock_now')}</button>
              </Row>
              <Row title={t('lock_idle')} desc={t('lock_idle_d')}>
                <select aria-label={t('lock_idle')} value={s.lock.idleMinutes} onChange={(e) => updateSettings({ lock: { ...s.lock, idleMinutes: +e.target.value } }, `Idle lock → ${e.target.value} min`)}>
                  <option value={1}>{t('idle_1')}</option><option value={10}>{t('idle_10')}</option><option value={30}>{t('idle_30')}</option>
                </select>
              </Row>
            </>}
          </section>

          <section className="card">
            <div className="card-head"><h2>{t('vault')}</h2></div>
            <Row title={t('vault_on')} desc={t('vault_on_d')}>
              <Switch label={t('vault_on')} checked={s.vault.enabled} onChange={(v) => {
                if (!v) { if (!vaultCount || confirm(t('confirm_vault_off'))) updateSettings({ vault: { ...s.vault, enabled: false } }, 'Reversible masking off'); }
                else if (s.vault.hash) updateSettings({ vault: { ...s.vault, enabled: true } }, 'Reversible masking on');
                else setModal('vault');
              }} />
            </Row>
            {s.vault.hash && (
              <Row title={t('vault_status', { n: vaultCount })}>
                <button className="btn btn-sm" onClick={() => setModal('restore')}>{t('restore_text')}</button>
                <button className="btn btn-sm" disabled={!vaultCount} onClick={() => setModal('vaultExport')}>{t('export_vault')}</button>
              </Row>
            )}
          </section>
        </div>

        <div style={{ flex: '1 1 420px', display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <section className="card">
            <div className="card-head"><h2>{t('network')}</h2></div>
            <Row title={t('offline_mode')} desc={t('offline_d')}><span className="badge-ok"><Icon name="shield" size={13} />{t('always_on')}</span></Row>
            <Row title={t('engine')} desc={t('engine_d')}><span className="pill">v1.0</span></Row>
            <Row title={t('about_detection')} desc={t('about_detection_d')}><span /></Row>
          </section>

          <section className="card">
            <div className="card-head"><h2>{t('shortcuts')}</h2></div>
            <Row title={t('hk_clip')} desc={t('hk_clip_d')}><kbd>{modKey}</kbd><kbd>⇧</kbd><kbd>M</kbd></Row>
            <Row title={t('hk_palette')} desc={t('hk_palette_d')}><kbd>{modKey}</kbd><kbd>K</kbd></Row>
            <Row title={t('tray')} desc={t('tray_d')}>
              <Switch label={t('tray')} checked={s.tray} onChange={(v) => updateSettings({ tray: v }, `Tray icon: ${v ? 'on' : 'off'}`)} />
            </Row>
          </section>

          <section className="card">
            <div className="card-head"><h2>{t('appearance')}</h2></div>
            <Row title={t('app_language')} desc={t('app_language_d')}>
              <Seg label={t('app_language')} value={s.uiLang} options={[['en', 'English'], ['ja', '日本語']]} onChange={(v) => updateSettings({ uiLang: v }, `App language → ${v}`)} />
            </Row>
            <Row title={t('detect_langs')} desc={t('detect_langs_d')}>
              <span className="pill">{t('lang_en')}</span><span className="pill">{t('lang_ja')}</span>
            </Row>
            <Row title={t('time_format')}>
              <Seg label={t('time_format')} value={s.hour12 ? '12' : '24'} options={[['12', t('time_12')], ['24', t('time_24')]]} onChange={(v) => updateSettings({ hour12: v === '12' }, `Time format → ${v}-hour`)} />
            </Row>
            <Row title={t('time_zone')} desc={t('time_zone_d')}>
              <select aria-label={t('time_zone')} value={s.timeZone} onChange={(e) => updateSettings({ timeZone: e.target.value }, `Time zone → ${e.target.value || 'system'}`)}>
                <option value="">{t('time_zone_system', { z: systemTimeZone() })}</option>
                {allTimeZones().map((z) => <option key={z} value={z}>{z}</option>)}
              </select>
            </Row>
            <Row title={t('theme')}>
              <Seg label={t('theme')} value={s.theme} options={[['light', t('theme_light')], ['dark', t('theme_dark')], ['system', t('theme_system')]]} onChange={(v) => updateSettings({ theme: v })} />
            </Row>
            <Row title={t('regions')} desc={t('regions_d')}>
              <div className="seg" role="group" aria-label={t('regions')}>
                {ALL_REGIONS.map((r) => (
                  <button key={r} aria-pressed={s.regions.includes(r)} className={s.regions.includes(r) ? 'on' : ''} onClick={() => toggleRegion(r)}>{r}</button>
                ))}
              </div>
            </Row>
          </section>

          <About />
        </div>
      </div>

      {modal === 'lock' && <PasswordModal title={t('set_password')} onClose={() => setModal(null)} onSubmit={async (pw) => { await setLockPassword(pw); toast(t('t_saved')); return null; }} />}
      {modal === 'vault' && <PasswordModal title={t('vault_password')} onClose={() => setModal(null)} onSubmit={async (pw) => { await setVaultPassword(pw); toast(t('t_saved')); return null; }} />}
      {modal === 'vaultExport' && <VaultExportModal onClose={() => setModal(null)} onSubmit={exportVault} />}
      {modal === 'restore' && <RestoreModal onClose={() => setModal(null)} />}
    </>
  );
}

function VaultExportModal({ onSubmit, onClose }: { onSubmit: (pw: string) => Promise<string | null>; onClose: () => void }) {
  const t = useT();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const go = async () => { const e = await onSubmit(pw); if (e) setErr(e); else onClose(); };
  return (
    <Modal title={t('export_vault')} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>{t('cancel')}</button>
      <button className="btn btn-primary" disabled={!pw} onClick={go}>{t('export_vault')}</button>
    </>}>
      <label className="field"><span>{t('vault_password')}</span>
        <input className="input" type="password" autoFocus value={pw} onChange={(e) => { setPw(e.target.value); setErr(null); }} onKeyDown={(e) => e.key === 'Enter' && pw && go()} />
      </label>
      {err && <p className="error">{err}</p>}
    </Modal>
  );
}
