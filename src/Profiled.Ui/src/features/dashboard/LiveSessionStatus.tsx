import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AppStatus } from '../../bridge/contracts';
import { UiIcon } from '../../shared/ui/UiPrimitives';
import { formatSessionElapsed, getIdleSessionDetail, getSessionElapsedSeconds, resolveLiveSessionState } from './liveSession';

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
  const detail = state !== 'active' && detailKey ? t(detailKey) : '';
  const error = state === 'error' ? status.sessionError || status.lastError : null;
  const canEnd = state === 'active' || (state === 'error' && Boolean(status.currentMode) && status.currentMode !== 'Work');

  return (
    <section className="pd-session" data-session-state={state} aria-label={t('dashboard.profileStatus')}>
      <div className="pd-session-summary" role="status">
        <h2 className="pd-session-label" title={label}><span className="pd-session-dot" aria-hidden="true" />{label}</h2>
        <p className="pd-session-name" title={name}>{name}</p>
        {detail ? <p className="pd-session-detail" title={error || detail}>{detail}</p> : null}
        {showElapsed ? <SessionElapsed key={activatedAt} activatedAt={activatedAt} label={t('dashboard.session.elapsed')} /> : null}
      </div>
      <div className="pd-session-control">
        <button type="button" className="pd-session-power" disabled={!canEnd || isModeSwitching} onClick={onEnd}
          aria-label={t('dashboard.switchToWorkMode')} title={canEnd ? t('dashboard.switchToWorkMode') : undefined}>
          <UiIcon name="power" size={20} />
        </button>
      </div>
    </section>
  );
}

// Elapsed time of the running profile, updated every second.
function SessionElapsed({ activatedAt, label }: { activatedAt: number; label: string }) {
  const [seconds, setSeconds] = useState(() => getSessionElapsedSeconds(activatedAt, Date.now()));

  useEffect(() => {
    const update = () => setSeconds(getSessionElapsedSeconds(activatedAt, Date.now()));
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [activatedAt]);

  return (
    <p className="pd-session-elapsed">
      <span className="pd-visually-hidden">{label} </span>
      <time dateTime={`PT${seconds}S`}>{formatSessionElapsed(seconds)}</time>
    </p>
  );
}
