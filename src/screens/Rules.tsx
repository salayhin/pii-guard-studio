import { useMemo, useState } from 'react';
import { ALL_TYPES, isProfile, REPLACEMENTS, TYPE_INFO, upgradeProfile, type CustomPattern, type Profile, type Replacement } from '../engine';
import { Modal, Switch, TypeChip } from '../components/common';
import { randomHex } from '../lib/crypto';
import { pickFile, saveFile } from '../lib/platform';
import {
  activeProfile, addProfile, audit, deleteProfile, setActiveProfile, toast, updateProfile, useApp, useT,
} from '../store/store';

const CONFS = [0.5, 0.6, 0.7, 0.8, 0.9, 0.95];

export function Rules() {
  const t = useT();
  const lang = useApp((s) => s.settings.uiLang);
  const profiles = useApp((s) => s.profiles);
  const activeId = useApp((s) => s.settings.activeProfileId);
  const regions = useApp((s) => s.settings.regions);
  const p = useMemo(() => activeProfile(), [profiles, activeId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [editing, setEditing] = useState<CustomPattern | null>(null);
  const [newName, setNewName] = useState<string | null>(null);
  const [testText, setTestText] = useState('Escalated by EMP-204518 on CS-88412');
  const [denyInput, setDenyInput] = useState('');
  const [allowInput, setAllowInput] = useState('');

  const onCount = ALL_TYPES.filter((ty) => p.types[ty].enabled).length;
  const upd = (fn: (x: Profile) => Profile, detail: string) => updateProfile(p.id, fn, detail);

  const testResults = useMemo(() => p.customPatterns.map((cp) => {
    try {
      const m = testText.match(new RegExp(cp.regex, 'g')) ?? [];
      return { cp, ok: true, m };
    } catch { return { cp, ok: false, m: [] as string[] }; }
  }), [p.customPatterns, testText]);

  const exportProfile = async () => {
    const name = `pii-guard-studio-profile-${p.name.toLowerCase().replace(/\W+/g, '-')}.json`;
    if (await saveFile(name, JSON.stringify({ ...p, builtIn: undefined }, null, 2), 'application/json')) {
      toast(t('t_exported', { f: name }));
      audit('exported', `Profile exported: ${p.name}`);
    }
  };
  const importProfile = async () => {
    const file = await pickFile(['json']);
    if (!file) return;
    try {
      const x = JSON.parse(new TextDecoder().decode(file.bytes));
      if (!isProfile(x)) throw new Error('bad');
      addProfile({ ...upgradeProfile(x), id: randomHex(6), builtIn: false, description: x.description ?? { en: '', ja: '' } });
      toast(t('t_imported'));
    } catch { toast(t('t_import_bad'), 'err'); }
  };

  const addWord = (kind: 'allow' | 'deny', value: string) => {
    const v = value.trim();
    if (!v || p[kind].includes(v)) return;
    upd((x) => ({ ...x, [kind]: [...x[kind], v] }), `${kind === 'deny' ? 'Always mask' : 'Never mask'} + “${v}”`);
  };
  const removeWord = (kind: 'allow' | 'deny', v: string) =>
    upd((x) => ({ ...x, [kind]: x[kind].filter((w) => w !== v) }), `${kind === 'deny' ? 'Always mask' : 'Never mask'} − “${v}”`);

  return (
    <>
      <header className="page-head">
        <div>
          <h1>{t('nav_rules')}</h1>
          <p className="sub">{t('rules_sub')}</p>
        </div>
        <div className="row">
          <button className="btn btn-lg" onClick={importProfile}>{t('import_profile')}</button>
          <button className="btn btn-lg" onClick={exportProfile}>{t('export_profile')}</button>
          <button className="btn btn-primary btn-lg" onClick={() => setNewName(`${p.name} copy`)}>{t('new_profile')}</button>
        </div>
      </header>

      <section aria-label="Profiles" className="row" style={{ gap: 14, alignItems: 'stretch' }}>
        {profiles.map((x) => {
          const on = x.id === activeId;
          return (
            <button key={x.id} aria-pressed={on} onClick={() => setActiveProfile(x.id)} className="card"
              style={{ flex: '1 1 220px', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8, padding: 16, textAlign: 'left', borderWidth: on ? 2 : 1, borderColor: on ? 'var(--accent)' : 'var(--border)', margin: on ? 0 : 1 }}>
              <span className="row" style={{ justifyContent: 'space-between', width: '100%' }}>
                <strong style={{ fontSize: 15 }}>{x.name}</strong>
                <span className={on ? 'chip' : 'tag'} style={on ? { background: 'var(--accent)', color: '#fff', height: 22, fontSize: 11 } : undefined}>{on ? t('active') : t('use')}</span>
              </span>
              <span className="small muted" style={{ lineHeight: 1.5 }}>{x.description[lang]}</span>
              <span className="small">{t('profile_meta', { a: ALL_TYPES.filter((ty) => x.types[ty].enabled).length, b: x.customPatterns.length })}</span>
            </button>
          );
        })}
      </section>
      <p className="small muted" style={{ margin: '-8px 0 0' }}>{t('regions_note', { r: regions.join(' · ') })}</p>

      <div className="cols">
        <section className="card table-wrap" style={{ flex: '3 1 600px' }}>
          <div className="card-head">
            <h2>{t('types_title', { p: p.name })}</h2>
            <div className="row">
              <Switch checked={!!p.model} label={t('use_model')} onChange={(v) => upd((x) => ({ ...x, model: v }), `Use Model ${v ? 'on' : 'off'}`)} />
              <span className="small">{t('use_model')}</span>
              <span className="small muted">{t('types_on', { a: onCount, b: ALL_TYPES.length })}</span>
              {!p.builtIn && <button className="btn btn-sm btn-ghost-danger" onClick={() => deleteProfile(p.id)}>{t('delete_profile')}</button>}
            </div>
          </div>
          <table className="data">
            <thead><tr>
              <th scope="col" style={{ width: '24%' }}>{t('col_type')}</th>
              <th scope="col" style={{ width: '32%' }}>{t('col_method')}</th>
              <th scope="col" style={{ width: '20%' }}>{t('col_replace')}</th>
              <th scope="col" style={{ width: '14%' }}>{t('col_min_conf')}</th>
              <th scope="col" style={{ width: '10%' }}>{t('col_on')}</th>
            </tr></thead>
            <tbody>
              {ALL_TYPES.map((ty) => {
                const r = p.types[ty];
                const label = TYPE_INFO[ty][lang];
                return (
                  <tr key={ty} style={{ opacity: r.enabled ? 1 : 0.6 }}>
                    <th scope="row" style={{ textAlign: 'left', background: 'transparent', borderBottom: '1px solid var(--divider)', padding: '11px 14px' }}><TypeChip type={ty} lang={lang} /></th>
                    <td className="muted">{TYPE_INFO[ty].method[lang]}</td>
                    <td>
                      <select aria-label={`${label} ${t('col_replace')}`} value={r.replacement} style={{ height: 30, width: '100%' }}
                        onChange={(e) => upd((x) => ({ ...x, types: { ...x.types, [ty]: { ...r, replacement: e.target.value as Replacement } } }), `${ty} replacement → ${e.target.value}`)}>
                        {REPLACEMENTS.map((rep) => <option key={rep} value={rep}>{t(('rep_' + rep) as 'rep_default')}</option>)}
                      </select>
                    </td>
                    <td>
                      <select aria-label={`${label} ${t('col_min_conf')}`} value={r.minConfidence} style={{ height: 30 }}
                        onChange={(e) => upd((x) => ({ ...x, types: { ...x.types, [ty]: { ...r, minConfidence: Number(e.target.value) } } }), `${ty} min confidence → ${e.target.value}`)}>
                        {CONFS.map((v) => <option key={v} value={v}>{Math.round(v * 100)}%</option>)}
                      </select>
                    </td>
                    <td><Switch checked={r.enabled} label={label} onChange={(v) => upd((x) => ({ ...x, types: { ...x.types, [ty]: { ...r, enabled: v } } }), `${ty} ${v ? 'on' : 'off'}`)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <div style={{ flex: '2 1 340px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <section className="card">
            <div className="card-head">
              <h2>{t('custom_patterns')}</h2>
              <button className="btn btn-sm" onClick={() => setEditing({ id: '', name: '', regex: '', token: '' })}>{t('add_pattern')}</button>
            </div>
            {p.customPatterns.map((cp) => (
              <div key={cp.id} style={{ padding: '12px 16px', borderBottom: '1px solid var(--divider)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="row" style={{ justifyContent: 'space-between' }}>
                  <strong style={{ fontSize: 13 }}>{cp.name}</strong>
                  <span className="row" style={{ gap: 6 }}>
                    <span className="mono small" style={{ color: 'var(--accent-text)' }}>[{cp.token}_n]</span>
                    <button className="btn btn-sm" onClick={() => setEditing(cp)}>{t('edit')}</button>
                    <button className="btn btn-sm btn-ghost-danger" onClick={() => upd((x) => ({ ...x, customPatterns: x.customPatterns.filter((c) => c.id !== cp.id) }), `Pattern deleted: ${cp.name}`)}>{t('delete')}</button>
                  </span>
                </span>
                <code className="mono small" style={{ background: 'var(--table-head)', border: '1px solid var(--divider)', borderRadius: 6, padding: '6px 8px', wordBreak: 'break-all' }}>{cp.regex}</code>
              </div>
            ))}
            <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label className="small muted" htmlFor="ptest" style={{ fontWeight: 600 }}>{t('test_pattern')}</label>
              <input id="ptest" className="input mono" value={testText} onChange={(e) => setTestText(e.target.value)} />
              {testResults.map(({ cp, ok, m }) => (
                <span key={cp.id} className={ok ? 'badge-ok' : 'badge-bad'}>
                  {cp.name}: {ok ? `${t('matches', { n: m.length })}${m.length ? ' · ' + m.join(', ') : ''}` : t('invalid_regex')}
                </span>
              ))}
            </div>
          </section>

          <section className="card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {(['deny', 'allow'] as const).map((kind) => {
              const val = kind === 'deny' ? denyInput : allowInput;
              const setVal = kind === 'deny' ? setDenyInput : setAllowInput;
              const colors = kind === 'deny' ? { background: '#FFEDD5', color: '#9A3412' } : { background: '#E8F5EE', color: '#166534' };
              return (
                <div key={kind} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <h2>{kind === 'deny' ? t('always_mask') : t('never_mask')} <span className="small muted" style={{ fontWeight: 400 }}>{kind === 'deny' ? t('deny_hint') : t('allow_hint')}</span></h2>
                  <div className="row" style={{ gap: 6 }}>
                    {p[kind].map((w) => (
                      <span key={w} className="word" style={colors}>{w}<button aria-label={`${t('delete')} ${w}`} onClick={() => removeWord(kind, w)}>×</button></span>
                    ))}
                  </div>
                  <form className="row" style={{ gap: 6 }} onSubmit={(e) => { e.preventDefault(); addWord(kind, val); setVal(''); }}>
                    <input className="input grow" placeholder={t('add_word')} aria-label={t('add_word')} value={val} onChange={(e) => setVal(e.target.value)} />
                    <button className="btn">{t('add')}</button>
                  </form>
                </div>
              );
            })}
          </section>
        </div>
      </div>

      {editing && <PatternModal initial={editing} onClose={() => setEditing(null)} onSave={(cp) => {
        const exists = p.customPatterns.some((c) => c.id === cp.id);
        upd((x) => ({ ...x, customPatterns: exists ? x.customPatterns.map((c) => (c.id === cp.id ? cp : c)) : [...x.customPatterns, cp] }), `Pattern ${exists ? 'edited' : 'added'}: ${cp.name}`);
        setEditing(null);
      }} />}

      {newName !== null && (
        <Modal title={t('new_profile')} onClose={() => setNewName(null)}
          footer={<><button className="btn" onClick={() => setNewName(null)}>{t('cancel')}</button>
            <button className="btn btn-primary" disabled={!newName.trim()} onClick={() => {
              addProfile({ ...structuredClone(p), id: randomHex(6), name: newName.trim(), builtIn: false, description: { en: `Based on ${p.name}`, ja: `${p.name} をもとに作成` } });
              setNewName(null);
            }}>{t('save')}</button></>}>
          <label className="field"><span>{t('profile_name_prompt')}</span><input className="input" value={newName} onChange={(e) => setNewName(e.target.value)} /></label>
        </Modal>
      )}
    </>
  );
}

function PatternModal({ initial, onClose, onSave }: { initial: CustomPattern; onClose: () => void; onSave: (cp: CustomPattern) => void }) {
  const t = useT();
  const [cp, setCp] = useState(initial);
  let valid = true;
  try { new RegExp(cp.regex); } catch { valid = false; }
  const ok = valid && cp.name.trim() && cp.regex.trim() && /^[A-Za-z0-9_぀-ヿ一-龯]+$/.test(cp.token);
  return (
    <Modal title={initial.id ? t('edit') : t('add_pattern')} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>{t('cancel')}</button><button className="btn btn-primary" disabled={!ok} onClick={() => onSave({ ...cp, id: cp.id || randomHex(6) })}>{t('save')}</button></>}>
      <label className="field"><span>{t('pattern_name')}</span><input className="input" value={cp.name} onChange={(e) => setCp({ ...cp, name: e.target.value })} placeholder="Employee ID" /></label>
      <label className="field"><span>{t('pattern_regex')}</span><input className="input mono" value={cp.regex} onChange={(e) => setCp({ ...cp, regex: e.target.value })} placeholder="\bEMP-\d{6}\b" />{!valid && <span className="error">{t('invalid_regex')}</span>}</label>
      <label className="field"><span>{t('pattern_token')}</span><input className="input mono" value={cp.token} onChange={(e) => setCp({ ...cp, token: e.target.value.toUpperCase() })} placeholder="EMP" /></label>
    </Modal>
  );
}
