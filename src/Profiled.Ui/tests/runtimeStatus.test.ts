import assert from 'node:assert/strict';
import test from 'node:test';
import { formatCurrentMode, formatTransientOperation } from '../src/app/status.ts';
import type { AppStatus } from '../src/bridge/contracts.ts';
import { formatSessionElapsed, getIdleSessionDetail, getSessionElapsedSeconds, resolveLiveSessionState } from '../src/features/dashboard/liveSession.ts';

const workModeStatus: AppStatus = {
  state: 'WorkMode',
  currentMode: 'Work',
  sessionState: 'Idle',
  sessionActivatedAt: null,
  sessionError: null,
  isBusy: false,
  displayMode: 'NativeDisplayConfig',
  selectedConsoleDisplay: null,
  hasGamingProfiles: true,
  activeProfileName: null,
  activeLauncher: null,
  lastOperation: 'Enter Work Mode',
  lastOperationDurationMs: 10,
  lastError: null,
  transientOperation: {
    kind: 'None',
    phase: 'None',
    isActive: false,
    messageKey: null,
    startedAt: null,
    transitionId: null
  },
  settingsPath: 'test'
};

test('Work Mode runtime snapshot renders Work Mode instead of gaming mode', () => {
  assert.equal(formatCurrentMode(workModeStatus), 'No active profile');
  assert.equal(workModeStatus.sessionState, 'Idle');
  assert.equal(workModeStatus.activeProfileName, null);
  assert.equal(workModeStatus.activeLauncher, null);
});

test('completed Work Mode status has no transient operation message', () => {
  assert.equal(formatTransientOperation(workModeStatus.transientOperation), '');
});

test('transient operation phase maps to localized status text', () => {
  const operation = {
    kind: 'ExitToWorkMode' as const,
    phase: 'RestoringDisplays' as const,
    isActive: true,
    messageKey: 'status.transient.restoringDisplays',
    startedAt: null,
    transitionId: 'work-1'
  };

  assert.equal(formatTransientOperation(operation, (key) => ({
    'status.transient.restoringDisplays': 'Przywracanie ekranów...'
  }[key] ?? key)), 'Przywracanie ekranów...');
});

test('profiles without an application show profile progress instead of application startup', () => {
  const operation = {
    kind: 'EnterProfile' as const, phase: 'ApplyingProfileSettings' as const,
    isActive: true, messageKey: null, startedAt: null, transitionId: 'profile-1'
  };
  assert.equal(formatTransientOperation(operation, (key) => key), 'status.transient.applyingProfileSettings');
});

test('live session reflects confirmed states without assuming a session in the restored gaming mode', () => {
  assert.equal(resolveLiveSessionState(workModeStatus), 'idle');
  assert.equal(resolveLiveSessionState({ ...workModeStatus, sessionState: 'EnteringProfile' }), 'starting');
  for (const sessionState of ['ProfileActive', 'LauncherActive', 'LaunchingGame', 'GameActive', 'ReturningToLauncher']) {
    assert.equal(resolveLiveSessionState({ ...workModeStatus, sessionState }), 'active');
  }
  assert.equal(resolveLiveSessionState({ ...workModeStatus, sessionState: 'ExitingToWorkMode' }), 'ending');
  assert.equal(resolveLiveSessionState({ ...workModeStatus, sessionState: 'Faulted' }), 'error');
  assert.equal(resolveLiveSessionState({ ...workModeStatus, state: 'GameShell', currentMode: 'GamingProfile' }), 'unknown');
});

test('elapsed time uses the activation timestamp and rolls over into hours', () => {
  const activatedAt = Date.parse('2026-11-27T12:00:00+01:00');
  assert.equal(getSessionElapsedSeconds(activatedAt, activatedAt - 1000), 0);
  assert.equal(formatSessionElapsed(getSessionElapsedSeconds(activatedAt, activatedAt + 61_999)), '00:01:01');
  assert.equal(formatSessionElapsed(getSessionElapsedSeconds(activatedAt, activatedAt + 3_600_000)), '01:00:00');
});

test('idle session has no extra message when the dashboard can start a profile', () => {
  assert.equal(getIdleSessionDetail(workModeStatus, true), null);
  assert.equal(getIdleSessionDetail(workModeStatus, false), 'dashboard.session.readinessUnconfirmed');
  assert.equal(getIdleSessionDetail({ ...workModeStatus, hasGamingProfiles: false }, true), 'dashboard.session.noSavedProfile');
  assert.equal(getIdleSessionDetail({ ...workModeStatus, isBusy: true }, true), 'dashboard.session.busy');
  assert.equal(getIdleSessionDetail({ ...workModeStatus, sessionError: 'Failed' }, true), 'dashboard.session.readinessUnconfirmed');
  assert.equal(getIdleSessionDetail({ ...workModeStatus, transientOperation: {
    ...workModeStatus.transientOperation, kind: 'DisplayDiscovery', isActive: true
  } }, true), 'dashboard.session.busy');
});
