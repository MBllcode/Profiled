import assert from 'node:assert/strict';
import test from 'node:test';
import { countActiveDisplays, enabledDesktopActions, formatDashboardTimestamp, profileSectionForStep } from '../src/features/dashboard/dashboardModel.ts';
import { createProfile, normalizeProfileKind, profilesFromSettings } from '../src/features/profiles/profileModel.ts';
import type { AppSettings } from '../src/bridge/contracts.ts';

const labels = {
  today: (time: string) => `Today, ${time}`,
  yesterday: (time: string) => `Yesterday, ${time}`,
  other: (date: string, time: string) => `${date}, ${time}`
};

test('formats dashboard timestamps relative to the current day', () => {
  const now = new Date(2026, 11, 2, 18, 0);
  assert.equal(formatDashboardTimestamp(new Date(2026, 11, 2, 14, 27).toISOString(), now, 'en-GB', labels), 'Today, 14:27');
  assert.equal(formatDashboardTimestamp(new Date(2026, 11, 1, 9, 5).toISOString(), now, 'en-GB', labels), 'Yesterday, 09:05');
  assert.equal(formatDashboardTimestamp(new Date(2026, 10, 20, 8, 0).toISOString(), now, 'en-GB', labels), '20 Nov, 08:00');
  assert.equal(formatDashboardTimestamp(new Date(2025, 10, 20, 8, 0).toISOString(), now, 'en-GB', labels), '20 Nov 2025, 08:00');
  assert.equal(formatDashboardTimestamp(null, now, 'en-GB', labels), null);
  assert.equal(formatDashboardTimestamp('not a date', now, 'en-GB', labels), null);
});

test('counts active displays and enabled desktop actions', () => {
  const profile = createProfile({
    name: 'PCGAMING',
    layout: { displays: [{ isActive: true }, { isActive: false }, { isActive: true }] } as never
  }, {
    behaviour: { hideDesktopIcons: true, hideTaskbar: true, closeVisibleWindows: false, minimizeRemainingWindows: false, moveCursorToCorner: false, hideCursor: false, startLauncher: true, bringLauncherToForeground: true }
  });

  assert.equal(countActiveDisplays(profile.layout), 2);
  assert.deepEqual(enabledDesktopActions(profile), ['hideTaskbar', 'hideDesktopIcons']);
});

test('reads the profile kind and edit time, treating older profiles as gaming profiles', () => {
  assert.equal(normalizeProfileKind('work'), 'Work');
  assert.equal(normalizeProfileKind(undefined), 'Gaming');
  assert.equal(createProfile({ name: 'NEW', layout: { displays: [] } }).kind, 'Gaming');

  const settings = {
    display: {
      gamingProfiles: [{ id: 'a', name: 'DESK', layout: { displays: [] } }, { id: 'b', name: 'OLD', layout: { displays: [] } }],
      gamingProfileConfigurations: [
        { profileName: 'DESK', kind: 'Work', lastEditedAt: '2026-12-02T13:27:00Z', behaviour: {}, launcher: { type: 'None' }, hotkeys: { enterProfile: '', enterWorkMode: '' }, controllerShortcut: null },
        { profileName: 'OLD', behaviour: {}, launcher: { type: 'None' }, hotkeys: { enterProfile: '', enterWorkMode: '' }, controllerShortcut: null }
      ]
    },
    gaming: {},
    launcher: { type: 'None' },
    hotkeys: { gamingMode: '' }
  } as unknown as AppSettings;

  const [desk, old] = profilesFromSettings(settings);
  assert.equal(desk.kind, 'Work');
  assert.equal(desk.lastEditedAt, '2026-12-02T13:27:00Z');
  assert.equal(old.kind, 'Gaming');
  assert.equal(old.lastEditedAt, null);
});

test('each profile editor step maps to the dashboard tab that shows it', () => {
  assert.equal(profileSectionForStep('gaming-display'), 'displays');
  assert.equal(profileSectionForStep('launcher'), 'applications');
  assert.equal(profileSectionForStep('profile-behaviour'), 'desktop');
  assert.equal(profileSectionForStep('controller'), 'shortcuts');
  assert.equal(profileSectionForStep('app-behaviour'), null);
  assert.equal(profileSectionForStep('work-display'), null);
});
