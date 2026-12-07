import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { UpdateStatus } from '../bridge/contracts';
import { sendBridgeCommand, subscribeBridgeEvent } from '../bridge/webViewBridge';
import { UiIcon } from '../shared/ui/UiPrimitives';
import { parseReleaseNotes, selectReleaseNotes } from './releaseNotes';

const idle: UpdateStatus = { phase: 'idle', progress: 0 };
const currentNoticeMs = 5000;
type UpdateCommand = 'checkForUpdate' | 'downloadUpdate' | 'installUpdate';
const UpdateContext = createContext({
  status: idle,
  allowInstall: false,
  setAllowInstall: (_allowed: boolean) => {},
  run: (_command: UpdateCommand) => {}
});

export function UpdateProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState(idle);
  const [allowInstall, setAllowInstall] = useState(false);
  useEffect(() => {
    let alive = true;
    const unsubscribe = subscribeBridgeEvent('updateChanged', event => setStatus((event as { status: UpdateStatus }).status));
    void sendBridgeCommand<UpdateStatus>('getUpdateStatus').then(next => {
      if (alive) setStatus(next);
    }, () => {});
    return () => { alive = false; unsubscribe(); };
  }, []);
  const run = useCallback((command: UpdateCommand) => {
    if (command === 'installUpdate' && !allowInstall) return;
    void sendBridgeCommand<UpdateStatus>(command).then(setStatus, () => setStatus(current => ({ ...current, error: 'installFailed' })));
  }, [allowInstall]);

  return <UpdateContext.Provider value={{ status, allowInstall, setAllowInstall, run }}>{children}</UpdateContext.Provider>;
}

export function useUpdate() {
  return useContext(UpdateContext);
}

export function UpdatePanel({ manual = false }: { manual?: boolean }) {
  const { t, i18n } = useTranslation();
  const { status, allowInstall, run } = useUpdate();
  const busy = ['checking', 'downloading', 'installing'].includes(status.phase);
  const showBlocked = status.phase === 'ready' && !allowInstall && !status.error;
  // "Up to date" answers the user's own check only, and fades after a few seconds.
  const checkRequestedRef = useRef(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!checkRequestedRef.current || status.phase === 'checking') return;
    checkRequestedRef.current = false;
    if (status.phase !== 'current' || status.error) return;
    setShowCurrent(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => setShowCurrent(false), currentNoticeMs);
  }, [status]);
  useEffect(() => () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
  }, []);
  const checkForUpdate = () => {
    checkRequestedRef.current = true;
    setShowCurrent(false);
    run('checkForUpdate');
  };
  return <section className="update-panel" aria-label={t('update.title')}>
    {manual ? <button type="button" className="secondary-button" disabled={busy} onClick={checkForUpdate}>
      <UiIcon name="refresh" size={15} />{t('update.check')}
    </button> : null}
    <div aria-live="polite">
      {status.phase === 'checking' ? <p>{t('update.checking')}</p> : null}
      {manual && showCurrent && status.phase === 'current' && !status.error ? <p>{t('update.current')}</p> : null}
      {status.version ? <p>{t('update.version', { version: status.version })}</p> : null}
      {status.error || showBlocked ? <p className="error-line">{t('update.error.' + (status.error ?? 'blocked'))}</p> : null}
      {status.phase === 'installing' ? <p>{t('update.installing')}</p> : null}
    </div>
    {status.notes ? <details className="update-notes">
      <summary>{t('update.notes')}</summary>
      <ReleaseNotes body={status.notes} language={i18n.resolvedLanguage} />
    </details> : null}
    {status.phase === 'downloading' ? <div className="update-progress">
      <label>{t('update.progress', { progress: status.progress })}
        <progress max={100} value={status.progress} />
      </label>
    </div> : null}
    {status.phase === 'available' && status.error !== 'unsigned' ? <button type="button" className="primary-button" onClick={() => run('downloadUpdate')}>
      {t('update.download')}
    </button> : null}
    {status.phase === 'ready' ? <button type="button" className="primary-button" disabled={!allowInstall} onClick={() => run('installUpdate')}>
      {t('update.install')}
    </button> : null}
  </section>;
}

function ReleaseNotes({ body, language }: { body: string; language: string | undefined }) {
  const blocks = parseReleaseNotes(selectReleaseNotes(body, language));
  return <div className="update-notes-body">
    {blocks.map((block, index) => block.kind === 'heading' ? <h3 key={index}>{block.text}</h3>
      : block.kind === 'list' ? <ul key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}</ul>
      : <p key={index}>{block.text}</p>)}
  </div>;
}
