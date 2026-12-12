import { go, useApp, useT, type Screen } from '../store/store';
import type { MsgKey } from '../lib/i18n';
import { Icon, useFormat } from './common';

const TOP: [Screen, MsgKey][] = [['workspace', 'nav_workspace'], ['files', 'nav_files'], ['dashboard', 'nav_dashboard'], ['review', 'nav_review'], ['history', 'nav_history']];
const BOTTOM: [Screen, MsgKey][] = [['rules', 'nav_rules'], ['audit', 'nav_audit'], ['settings', 'nav_settings']];

export function Sidebar() {
  const t = useT();
  const screen = useApp((s) => s.screen);
  const count = useApp((s) => s.scans.length);
  const now = useApp((s) => s.now);
  const f = useFormat();
  const item = ([id, key]: [Screen, MsgKey]) => (
    <button key={id} className="nav-item" aria-current={screen === id ? 'page' : undefined} onClick={() => go(id)}>
      {t(key)}
      {id === 'history' && <span className="nav-badge">{count}</span>}
    </button>
  );
  return (
    <nav className="sidebar" aria-label="Main">
      <div className="brand">
        <div className="brand-mark" style={{ color: '#fff' }}><Icon name="shield" size={20} /></div>
        <div>
          <div className="brand-name">PII Guard Studio</div>
          <div className="brand-tag">{t('tagline')}</div>
        </div>
      </div>
      <div className="nav">
        <div className="nav-group">{t('nav_mask')}</div>
        {TOP.map(item)}
        <div className="nav-group">{t('nav_govern')}</div>
        {BOTTOM.map(item)}
      </div>
      <div className="clock" aria-label={t('local_time')}>
        <span className="clock-cap">{t('local_time')}</span>
        <span className="clock-time">{f.time(now)}</span>
        <span className="clock-date">{f.longDate(now)}</span>
        <span className="clock-date">{t('time_zone')} {f.zone(now)}</span>
        <span className="clock-status"><span className="dot" />{t('offline')}</span>
        <span className="clock-cap" style={{ textTransform: 'none' }}>v{__APP_VERSION__}</span>
      </div>
    </nav>
  );
}
