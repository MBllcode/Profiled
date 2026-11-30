import type { AppStatus } from '../../bridge/contracts';

export function resolveLiveSessionState(status: AppStatus) {
  switch (status.sessionState) {
    case 'EnteringProfile': return 'starting';
    case 'ExitingToWorkMode': return 'ending';
    case 'Faulted': return 'error';
    case 'ProfileActive':
    case 'LauncherActive':
    case 'LaunchingGame':
    case 'GameActive':
    case 'ReturningToLauncher': return 'active';
  }

  switch (status.state) {
    case 'SwitchingToConsole': return 'starting';
    case 'SwitchingToWork': return 'ending';
    case 'Error': return 'error';
    case 'WorkMode': return 'idle';
    default: return status.currentMode === 'Work' ? 'idle' : 'unknown';
  }
}

export function getSessionElapsedSeconds(activatedAt: number, now: number) {
  return Math.max(0, Math.floor((now - activatedAt) / 1000));
}

export function getIdleSessionDetail(status: AppStatus, canStartProfile: boolean) {
  if (status.isBusy || status.transientOperation?.isActive) return 'dashboard.session.busy';
  if (!status.hasGamingProfiles) return 'dashboard.session.noSavedProfile';
  if (!canStartProfile || status.lastError || status.sessionError) return 'dashboard.session.readinessUnconfirmed';
  return null;
}

export function formatSessionElapsed(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [hours, minutes, seconds % 60].map(part => String(part).padStart(2, '0')).join(':');
}
