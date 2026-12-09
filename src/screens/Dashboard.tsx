import { useMemo, useState } from 'react';
import { riskLevel, TYPE_INFO, type PiiType } from '../engine';
import { useFormat } from '../components/common';
import { locale } from '../lib/i18n';
import { openScan, useApp, useT } from '../store/store';

const PERIODS = { last_7: 7, last_30: 30, this_year: 365 } as const;
const DAY = 864e5;

export function Dashboard() {
  const t = useT();
  const f = useFormat();
  const lang = useApp((s) => s.settings.uiLang);
  const scans = useApp((s) => s.scans);
  const [period, setPeriod] = useState<keyof typeof PERIODS>('last_7');

  const d = useMemo(() => {
    const days = PERIODS[period];
    const now = Date.now();
    const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
    const from = startOfToday.getTime() - (days - 1) * DAY;
    const cur = scans.filter((s) => s.at >= from);
    const prev = scans.filter((s) => s.at >= from - days * DAY && s.at < from);
    const entities = cur.reduce((a, s) => a + s.total, 0);
    const chars = cur.reduce((a, s) => a + s.chars, 0);
    const maskedChars = cur.reduce((a, s) => a + s.maskedChars, 0);
    const msPer1k = chars ? cur.reduce((a, s) => a + s.ms, 0) / (chars / 1000) : 0;
    const high = cur.filter((s) => riskLevel(s.risk) === 'high');
    // Bars: one per day for 7/30 days, one per month for a year.
    const bars: { label: string; v: number; today: boolean }[] = [];
    if (days <= 30) {
      for (let i = 0; i < days; i++) {
        const a = from + i * DAY, b = a + DAY;
        bars.push({ label: new Date(a).toLocaleDateString(locale(lang), days === 7 ? { weekday: 'short' } : { day: 'numeric' }), v: cur.filter((s) => s.at >= a && s.at < b).length, today: b > now });
      }
    } else {
      const m0 = new Date(); m0.setDate(1); m0.setHours(0, 0, 0, 0);
      for (let i = 11; i >= 0; i--) {
        const a = new Date(m0); a.setMonth(m0.getMonth() - i);
        const b = new Date(a); b.setMonth(a.getMonth() + 1);
        bars.push({ label: a.toLocaleDateString(locale(lang), { month: 'short' }), v: scans.filter((s) => s.at >= a.getTime() && s.at < b.getTime()).length, today: i === 0 });
      }
    }
    const byType: Partial<Record<PiiType, number>> = {};
    cur.forEach((s) => Object.entries(s.counts).forEach(([k, v]) => { byType[k as PiiType] = (byType[k as PiiType] || 0) + (v ?? 0); }));
    const types = Object.entries(byType).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).slice(0, 7) as [PiiType, number][];
    const top = [...cur].sort((a, b) => b.risk - a.risk).slice(0, 5);
    const change = prev.length ? Math.round(((cur.length - prev.length) / prev.length) * 100) : null;
    return { cur, entities, chars, maskedChars, msPer1k, high, bars, types, top, change };
  }, [scans, period, lang]);

  const maxBar = Math.max(1, ...d.bars.map((b) => b.v));
  const maxType = Math.max(1, ...d.types.map(([, v]) => v));
  const levelStyle = { high: ['#FEE2E2', '#991B1B', 'risk_high'], medium: ['#FEF3C7', '#92400E', 'risk_medium'], low: ['#E8F5EE', '#166534', 'risk_low'] } as const;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>{t('nav_dashboard')}</h1>
          <p className="sub">{t('dash_sub')}</p>
        </div>
        <select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as keyof typeof PERIODS)} style={{ height: 40 }}>
          {(Object.keys(PERIODS) as (keyof typeof PERIODS)[]).map((p) => <option key={p} value={p}>{t(p)}</option>)}
        </select>
      </header>

      <section className="kpis" aria-label="Key figures">
        <div className="kpi"><span className="kpi-label">{t('k_scans')}</span><span className="kpi-value">{f.num(d.cur.length)}</span>
          {d.change !== null && <span className="kpi-sub" style={{ color: d.change >= 0 ? 'var(--ok)' : 'var(--text-2)' }}>{t('vs_prev', { p: `${d.change >= 0 ? '+' : ''}${d.change}%` })}</span>}</div>
        <div className="kpi"><span className="kpi-label">{t('k_entities')}</span><span className="kpi-value">{f.num(d.entities)}</span><span className="kpi-sub">{t('per_scan', { n: d.cur.length ? (d.entities / d.cur.length).toFixed(1) : '0' })}</span></div>
        <div className="kpi"><span className="kpi-label">{t('k_chars')}</span><span className="kpi-value">{f.num(d.chars)}</span><span className="kpi-sub">{t('pct_pii', { n: d.chars ? ((d.maskedChars / d.chars) * 100).toFixed(1) : '0' })}</span></div>
        <div className="kpi"><span className="kpi-label">{t('k_avg')}</span><span className="kpi-value">{d.msPer1k.toFixed(2)} ms</span><span className="kpi-sub">{t('per_1k')}</span></div>
        <div className="kpi"><span className="kpi-label">{t('k_high')}</span><span className="kpi-value" style={{ color: d.high.length ? 'var(--danger)' : undefined }}>{d.high.length}</span><span className="kpi-sub">{t('high_desc')}</span></div>
      </section>

      <div className="cols" style={{ alignItems: 'stretch' }}>
        <section className="card card-body" style={{ flex: '3 1 520px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2>{t('scans_per_day')}</h2>
          <div className="vbars" role="img" aria-label={`${t('scans_per_day')}: ${d.bars.map((b) => `${b.label} ${b.v}`).join(', ')}`}>
            {d.bars.map((b, i) => (
              <div key={i} className={'vbar' + (b.today ? ' today' : '')}>
                {d.bars.length <= 12 && <span className="small" style={{ fontWeight: 600 }}>{b.v}</span>}
                <div style={{ height: `${(b.v / maxBar) * 170}px` }} />
              </div>
            ))}
          </div>
          <div className="row" aria-hidden="true" style={{ gap: 10, flexWrap: 'nowrap', padding: '0 4px', marginTop: -6 }}>
            {d.bars.map((b, i) => <span key={i} className="small muted" style={{ flex: 1, textAlign: 'center', overflow: 'hidden' }}>{d.bars.length > 12 && i % 5 ? '' : b.label}</span>)}
          </div>
        </section>

        <section className="card card-body" style={{ flex: '2 1 340px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2>{t('most_types')}</h2>
          {d.types.length === 0 && <p className="muted">{t('no_data')}</p>}
          {d.types.map(([ty, v]) => (
            <div key={ty} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span className="row" style={{ justifyContent: 'space-between', fontSize: 13 }}><span>{TYPE_INFO[ty][lang]}</span><span className="mono muted">{f.num(v)}</span></span>
              <div className="bar-track"><div className="bar-fill" style={{ width: `${(v / maxType) * 100}%` }} /></div>
            </div>
          ))}
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h2>{t('top_risk')}</h2><span className="small muted">{t('risk_note')}</span></div>
        {d.top.length === 0 && <p className="empty">{t('no_data')}</p>}
        {d.top.map((s) => {
          const [bg, fg, key] = levelStyle[riskLevel(s.risk)];
          const found = Object.entries(s.counts).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).slice(0, 3).map(([k, v]) => `${TYPE_INFO[k as PiiType][lang]} ${v}`).join(' · ');
          return (
            <div key={s.id} className="card-row" style={{ flexWrap: 'wrap', fontSize: 13 }}>
              <span className="chip" style={{ background: bg, color: fg, width: 64, justifyContent: 'center' }}>{t(key)}</span>
              <span className="mono ellipsis" style={{ flex: '1 1 220px', minWidth: 0, fontSize: 12.5 }}>{s.masked.replace(/\s+/g, ' ').slice(0, 80)}</span>
              <span className="muted">{found}</span>
              <span className="mono muted" style={{ width: 130 }}>{f.date(s.at)} {f.time(s.at).slice(0, 5)}</span>
              <button className="btn btn-sm" onClick={() => openScan(s.id)}>{t('open')}</button>
            </div>
          );
        })}
      </section>
    </>
  );
}
