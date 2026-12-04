import type { DisplayLayoutSnapshot } from '../../bridge/contracts';
import type { Profile, ProfileBehaviour } from '../profiles/profileModel';

// Desktop actions a profile can apply, in the order the editor lists them.
export const desktopActionKeys = [
  'closeVisibleWindows',
  'minimizeRemainingWindows',
  'hideTaskbar',
  'hideDesktopIcons',
  'hideCursor',
  'moveCursorToCorner'
] as const satisfies ReadonlyArray<keyof ProfileBehaviour>;

export type DesktopActionKey = typeof desktopActionKeys[number];

/** The sections of a profile, each a tab on the dashboard and a step of the profile editor. */
export type ProfileSection = 'displays' | 'applications' | 'desktop' | 'shortcuts';

export const profileSectionSteps = {
  displays: 'gaming-display',
  applications: 'launcher',
  desktop: 'profile-behaviour',
  shortcuts: 'controller'
} as const satisfies Record<ProfileSection, string>;

/** The dashboard tab that shows what an editor step edits, or null for steps outside a profile. */
export function profileSectionForStep(stepId: string): ProfileSection | null {
  const entry = Object.entries(profileSectionSteps).find(([, step]) => step === stepId);
  return entry ? entry[0] as ProfileSection : null;
}

export function countActiveDisplays(layout: DisplayLayoutSnapshot | null | undefined) {
  return layout?.displays.filter(display => display.isActive).length ?? 0;
}

export function enabledDesktopActions(profile: Pick<Profile, 'behaviour'>): DesktopActionKey[] {
  return desktopActionKeys.filter(key => profile.behaviour[key]);
}

export type TimestampLabels = {
  today: (time: string) => string;
  yesterday: (time: string) => string;
  other: (date: string, time: string) => string;
};

/** Formats an ISO timestamp as "Today, 14:27", "Yesterday, 09:05" or "2 Dec 2026, 14:27". */
export function formatDashboardTimestamp(value: string | null | undefined, now: Date, locale: string | undefined, labels: TimestampLabels): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days === 0) return labels.today(time);
  if (days === 1) return labels.yesterday(time);
  const sameYear = date.getFullYear() === now.getFullYear();
  const day = new Intl.DateTimeFormat(locale, sameYear
    ? { day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
  return labels.other(day, time);
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}
