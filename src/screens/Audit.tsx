import { useMemo, useState } from 'react';
import { TYPE_INFO, type PiiType } from '../engine';
import { Icon, useFormat } from '../components/common';
import type { MsgKey } from '../lib/i18n';
import { saveFile } from '../lib/platform';
import { audit, toast, useApp, useT, verifyAudit, type AuditAction, type AuditEntry, type ScanRecord } from '../store/store';

const PAGE = 15;
const ACTIONS: AuditAction[] = ['masked', 'reviewed', 'copied', 'clipboard', 'rule', 'profile', 'settings', 'history_cleared', 'auto_deleted', 'restored', 'exported', 'data_deleted', 'unlock', 'model_failed'];
const ACTION_KEY: Record<AuditAction, MsgKey> = {
  masked: 'act_masked', reviewed: 'act_reviewed', copied: 'act_copied', clipboard: 'act_clipboard', rule: 'act_rule', profile: 'act_profile',
  settings: 'act_settings', history_cleared: 'act_history_cleared', auto_deleted: 'act_auto_deleted', restored: 'act_restored',
  exported: 'act_exported', data_deleted: 'act_data_deleted', unlock: 'act_unlock', model_failed: 'act_model_failed',
};
const ACTION_COLOR: Partial<Record<AuditAction, [string, string]>> = {
  masked: ['var(--accent-soft)', 'var(--accent-text)'], clipboard: ['var(--accent-soft)', 'var(--accent-text)'],
  reviewed: ['#FEF3C7', '#92400E'], copied: ['#E8F5EE', '#166534'], exported: ['#E8F5EE', '#166534'],
  history_cleared: ['#FEE2E2', '#991B1B'], auto_deleted: ['#FEE2E2', '#991B1B'], data_deleted: ['#FEE2E2', '#991B1B'], model_failed: ['#FEF3C7', '#92400E'],
};
const RANGES = { today: 864e5, last_7: 7 * 864e5, last_30: 30 * 864e5, all_time: Infinity } as const;
const RANGE_EN: Record<keyof typeof RANGES, string> = { today: 'Today', last_7: 'Last 7 days', last_30: 'Last 30 days', all_time: 'All time' };

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Latin-only text for the built-in PDF fonts. */
const pdfSafe = (s: string) => s.replace(/[^\x20-\x7E]/g, '?');

async function buildReport(entries: AuditEntry[], scans: ScanRecord[], rangeLabel: string, user: string, chainOk: boolean): Promise<Uint8Array> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  let y = 56;
  const line = (text: string, size = 10, bold = false, gap = 16) => {
    if (y > 790) { doc.addPage(); y = 56; }
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).text(pdfSafe(text), 48, y);
    y += gap;
  };
  doc.setFillColor(59, 75, 219).rect(0, 0, W, 8, 'F');
  line('PII Guard Studio compliance report', 20, true, 26);
  line(`Generated ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC by ${user}`, 10);
  line(`Period: ${rangeLabel}`, 10);
  line(`Audit log integrity: ${chainOk ? 'VERIFIED (SHA-256 hash chain intact)' : 'BROKEN - investigate'}`, 10, true, 24);

  line('Summary', 13, true, 18);
  const masked = scans.reduce((a, s) => a + s.total, 0);
  const chars = scans.reduce((a, s) => a + s.chars, 0);
  line(`Scans: ${scans.length}    Entities masked: ${masked}    Characters processed: ${chars}`);
  line(`Original text stored in history: ${scans.some((s) => s.original) ? 'yes (some scans)' : 'no'}`, 10, false, 24);

  line('Entities masked by type', 13, true, 18);
  const byType: Record<string, number> = {};
  scans.forEach((s) => Object.entries(s.counts).forEach(([k, v]) => { byType[k] = (byType[k] || 0) + (v ?? 0); }));
  const typeRows = Object.entries(byType).sort((a, b) => b[1] - a[1]);
  if (!typeRows.length) line('None');
  typeRows.forEach(([k, v]) => line(`${TYPE_INFO[k as PiiType].en}: ${v}`));
  y += 8;

  line('Actions', 13, true, 18);
  const byAction: Record<string, number> = {};
  entries.forEach((e) => { byAction[e.action] = (byAction[e.action] || 0) + 1; });
  Object.entries(byAction).forEach(([k, v]) => line(`${k}: ${v}`));
  y += 8;

  line('Events (newest first, up to 60)', 13, true, 18);
  [...entries].reverse().slice(0, 60).forEach((e) => {
    line(`${new Date(e.at).toISOString().slice(0, 19).replace('T', ' ')}  ${e.user}  ${e.action}  ${e.detail}  [${e.entities ?? '-'}]  ${e.outputHash ? e.outputHash.slice(0, 12) : ''}`, 8, false, 12);
  });
  return new Uint8Array(doc.output('arraybuffer'));
}

export function Audit() {
  const t = useT();
  const f = useFormat();
  const entries = useApp((s) => s.audit);
  const scans = useApp((s) => s.scans);
  const user = useApp((s) => s.user);
  const [q, setQ] = useState('');
  const [range, setRange] = useState<keyof typeof RANGES>('last_7');
  const [action, setAction] = useState<'all' | AuditAction>('all');
  const [page, setPage] = useState(0);
  const broken = useMemo(() => verifyAudit(entries), [entries]);

  const shown = useMemo(() => {
    const cutoff = Date.now() - RANGES[range];
    const ql = q.toLowerCase();
    return [...entries].reverse().filter((e) =>
      e.at >= cutoff && (action === 'all' || e.action === action) &&
      (!ql || e.user.toLowerCase().includes(ql) || e.detail.toLowerCase().includes(ql) || (e.outputHash ?? '').includes(ql)));
  }, [entries, q, range, action]);
  const rows = shown.slice(page * PAGE, page * PAGE + PAGE);

  const exportCsv = async () => {
    const head = ['time_utc', 'user', 'action', 'detail', 'profile', 'entities', 'output_sha256', 'prev_hash', 'hash'];
    const body = [...shown].reverse().map((e) => [new Date(e.at).toISOString(), e.user, e.action, e.detail, e.profile, e.entities ?? '', e.outputHash ?? '', e.prevHash, e.hash].map(csvCell).join(','));
    const name = `pii-guard-studio-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    if (await saveFile(name, '﻿' + [head.join(','), ...body].join('\n'), 'text/csv')) {
      toast(t('t_exported', { f: name }));
      audit('exported', `Audit CSV · ${shown.length} events`);
    }
  };
  const exportPdf = async () => {
    const cutoff = Date.now() - RANGES[range];
    const bytes = await buildReport(shown.slice().reverse(), scans.filter((s) => s.at >= cutoff), RANGE_EN[range], user, broken < 0);
    const name = `pii-guard-studio-compliance-${new Date().toISOString().slice(0, 10)}.pdf`;
    if (await saveFile(name, bytes, 'application/pdf')) {
      toast(t('t_exported', { f: name }));
      audit('exported', `Compliance report PDF · ${t(range)}`);
    }
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1>{t('nav_audit')}</h1>
          <p className="sub">{t('audit_sub')}</p>
        </div>
        <div className="row">
          <button className="btn btn-lg" onClick={exportCsv}>{t('export_csv')}</button>
          <button className="btn btn-primary btn-lg" onClick={exportPdf}>{t('report_pdf')}</button>
        </div>
      </header>

      <div className="card row" style={{ padding: '10px 12px' }} role="search">
        <label className="row" style={{ gap: 8, flex: '1 1 240px', border: '1px solid var(--input-border)', borderRadius: 8, padding: '0 10px', height: 36 }}>
          <Icon name="search" size={15} /><span className="sr-only">{t('search')}</span>
          <input className="grow" style={{ border: 0, outline: 'none', background: 'transparent', height: 34 }} placeholder={t('search_audit')} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        </label>
        <select aria-label="Period" value={range} onChange={(e) => { setRange(e.target.value as keyof typeof RANGES); setPage(0); }}>
          {(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((r) => <option key={r} value={r}>{t(r)}</option>)}
        </select>
        <select aria-label={t('col_action')} value={action} onChange={(e) => { setAction(e.target.value as AuditAction); setPage(0); }}>
          <option value="all">{t('all_actions')}</option>
          {ACTIONS.map((a) => <option key={a} value={a}>{t(ACTION_KEY[a])}</option>)}
        </select>
        <span style={{ marginLeft: 'auto' }} className={broken < 0 ? 'badge-ok' : 'badge-bad'}>
          <Icon name={broken < 0 ? 'shield' : 'warn'} size={14} />{broken < 0 ? t('chain_ok') : t('chain_bad', { n: broken + 1 })}
        </span>
      </div>

      <section className="card table-wrap">
        <table className="data">
          <thead><tr>
            <th scope="col" style={{ width: '13%' }}>{t('col_time')}</th>
            <th scope="col" style={{ width: '11%' }}>{t('col_user')}</th>
            <th scope="col" style={{ width: '14%' }}>{t('col_action')}</th>
            <th scope="col" style={{ width: '30%' }}>{t('col_detail')}</th>
            <th scope="col" style={{ width: '11%' }}>{t('col_profile')}</th>
            <th scope="col" style={{ width: '8%' }}>{t('col_entities')}</th>
            <th scope="col" style={{ width: '13%' }}>{t('col_hash')}</th>
          </tr></thead>
          <tbody>
            {rows.map((e) => {
              const [bg, fg] = ACTION_COLOR[e.action] ?? ['var(--muted-bg)', 'var(--text-2)'];
              return (
                <tr key={e.id}>
                  <td><div style={{ display: 'flex', flexDirection: 'column' }}><span className="mono" style={{ fontWeight: 500 }}>{f.time(e.at)}</span><span className="small muted">{f.date(e.at)}</span></div></td>
                  <td>{e.user}</td>
                  <td><span className="chip" style={{ background: bg, color: fg, height: 24 }}>{t(ACTION_KEY[e.action])}</span></td>
                  <td className="muted">{e.detail}</td>
                  <td>{e.profile}</td>
                  <td className="mono">{e.entities ?? '—'}</td>
                  <td className="mono small muted" title={e.outputHash ?? ''}>{e.outputHash ? `${e.outputHash.slice(0, 4)}…${e.outputHash.slice(-4)}` : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {shown.length === 0 && <p className="empty">{t('no_events')}</p>}
        <div className="row" style={{ justifyContent: 'space-between', padding: '10px 14px', borderTop: '1px solid var(--divider)' }}>
          <span className="small muted">{t('showing', { a: rows.length, b: shown.length })}</span>
          <span className="row" style={{ gap: 6 }}>
            <button className="btn btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('prev')}</button>
            <button className="btn btn-sm" disabled={(page + 1) * PAGE >= shown.length} onClick={() => setPage(page + 1)}>{t('next')}</button>
          </span>
        </div>
      </section>
    </>
  );
}
