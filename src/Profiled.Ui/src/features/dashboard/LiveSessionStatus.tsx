import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AppStatus } from '../../bridge/contracts';
import { UiIcon, type UiIconName } from '../../shared/ui/UiPrimitives';
import { formatSessionElapsed, getIdleSessionDetail, getSessionElapsedSeconds, resolveLiveSessionState } from './liveSession';

const sessionIcons = {
  idle: 'power',
  starting: 'startup',
  active: 'check',
  ending: 'refresh',
  error: 'warning',
  unknown: 'power'
} satisfies Record<ReturnType<typeof resolveLiveSessionState>, UiIconName>;

export function LiveSessionStatus({ status, canStartProfile, isModeSwitching, onEnd }: {
  status: AppStatus;
  canStartProfile: boolean;
  isModeSwitching: boolean;
  onEnd: () => void;
}) {
  const { t } = useTranslation();
  const state = resolveLiveSessionState(status);
  const label = t(state === 'idle' ? 'dashboard.session.active' : `dashboard.session.${state}`);
  const name = state === 'idle' ? t('dashboard.session.none')
    : status.activeProfileName || t(state === 'active' ? 'dashboard.session.nameUnavailable' : 'dashboard.session.unconfirmed');
  const activatedAt = Date.parse(status.sessionActivatedAt ?? '');
  const showElapsed = state === 'active' && Number.isFinite(activatedAt);
  const detailKey = state === 'idle' ? getIdleSessionDetail(status, canStartProfile) : `dashboard.session.${state}Detail`;
  const detail = !showElapsed && detailKey ? t(detailKey) : '';
  const error = state === 'error' ? status.sessionError || status.lastError : null;
  const canEnd = state === 'active' || (state === 'error' && Boolean(status.currentMode) && status.currentMode !== 'Work');

  return (
    <section className="dashboard-runtime" data-session-state={state} aria-label={t('dashboard.profileStatus')}>
      <div className="dashboard-runtime-summary" role="status">
        <h2 className="dashboard-sidebar-caption" title={label}>{label}</h2>
        <UiIcon name={sessionIcons[state]} size={18} className="dashboard-runtime-icon" />
        <p className="dashboard-runtime-line" title={name}>{name}</p>
        {detail && <span className="dashboard-runtime-announcement">{detail}</span>}
      </div>
      {(showElapsed || detail || canEnd) && (
        <div className="dashboard-runtime-controls">
          {showElapsed ? <SessionElapsed key={activatedAt} activatedAt={activatedAt} label={t('dashboard.session.elapsed')} />
            : detail && <p className="dashboard-runtime-detail" aria-hidden="true" title={error || detail}>{detail}</p>}
          {canEnd && <button type="button" className="dashboard-end-profile secondary-button" disabled={isModeSwitching} onClick={onEnd}
            aria-label={t('dashboard.switchToWorkMode')} title={t('dashboard.switchToWorkMode')}>
            <UiIcon name="undo" size={14} />{t('dashboard.session.endAction')}
          </button>}
        </div>
      )}
    </section>
  );
}

function SessionElapsed({ activatedAt, label }: { activatedAt: number; label: string }) {
  const [seconds, setSeconds] = useState(() => getSessionElapsedSeconds(activatedAt, Date.now()));

  useEffect(() => {
    const update = () => setSeconds(getSessionElapsedSeconds(activatedAt, Date.now()));
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [activatedAt]);

  return (
    <p className="dashboard-runtime-elapsed">
      <span>{label}</span>
      <time dateTime={`PT${seconds}S`}>{formatSessionElapsed(seconds)}</time>
    </p>
  );
}
