import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

export function LicenseNotices({ source, title, description, onClose }: {
  source: string;
  title: string;
  description?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const frame = frameRef.current;
    if (!dialog || !frame) return;
    if (!dialog.open) dialog.showModal();

    const listeners = new AbortController();
    function closeFromDocument(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        dialog?.close();
      }
    }
    function listenInDocument() {
      frame?.contentDocument?.addEventListener('keydown', closeFromDocument, { signal: listeners.signal });
    }
    frame.addEventListener('load', listenInDocument, { signal: listeners.signal });
    listenInDocument();
    return () => listeners.abort();
  }, []);

  return <dialog ref={dialogRef} className="license-dialog" aria-labelledby="license-dialog-title" onClose={onClose}>
    <header>
      <h2 id="license-dialog-title">{title}</h2>
      <form method="dialog"><button className="secondary-button">{t('licenses.close')}</button></form>
    </header>
    {description ? <p className="license-dialog-description">{description}</p> : null}
    <iframe ref={frameRef} title={title} src={source} />
  </dialog>;
}
