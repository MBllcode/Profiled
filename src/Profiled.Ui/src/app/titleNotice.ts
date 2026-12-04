/** The status notice shown in the middle of the window title bar. */
export type TitleNoticeTone = 'info' | 'progress' | 'error';

export interface TitleNotice {
  text: string;
  tone: TitleNoticeTone;
}

/**
 * Picks the one notice the title bar shows: a running operation first, then an error, then the latest completion
 * message. Idle or navigation messages that report nothing (such as "Done." or "Selected section for editing.") and a
 * message already shown beside its own action (a display failure on the dashboard) are left out.
 */
export function resolveTitleNotice({ transient, error, message, quietMessages = [], shownElsewhere = null }: {
  transient: string | null | undefined;
  error: string | null | undefined;
  message: string | null | undefined;
  quietMessages?: readonly string[];
  shownElsewhere?: string | null;
}): TitleNotice | null {
  const progress = transient?.trim();
  if (progress) return { text: progress, tone: 'progress' };
  const failure = error?.trim();
  if (failure && failure !== shownElsewhere) return { text: failure, tone: 'error' };
  const info = message?.trim();
  if (!info || info === shownElsewhere || quietMessages.includes(info)) return null;
  return { text: info, tone: 'info' };
}
