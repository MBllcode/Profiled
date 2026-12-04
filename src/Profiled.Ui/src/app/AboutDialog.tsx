import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AppAboutInfo } from '../bridge/contracts';
import { sendBridgeCommand, subscribeBridgeEvent } from '../bridge/webViewBridge';
import { LicenseNotices } from '../features/settings/components/LicenseNotices';
import { UiIcon } from '../shared/ui/UiPrimitives';
import { AppIcon } from '../shared/ui/AppIcon';
import { UpdatePanel } from './Updates';

export function AboutDialog() {
  const { t } = useTranslation();
  const title = t('about.title');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [info, setInfo] = useState<AppAboutInfo | null>(null);
  const [licenseDocument, setLicenseDocument] = useState<'app' | 'components' | null>(null);
  const [repositoryError, setRepositoryError] = useState(false);

  useEffect(() => subscribeBridgeEvent('aboutRequested', event => {
    setInfo((event as { info: AppAboutInfo }).info);
  }), []);

  // The About key lives in the window's title bar; the host takes its localized name from here.
  useEffect(() => {
    void sendBridgeCommand('setAboutLabel', { label: title }).catch(() => {});
  }, [title]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (info && dialog && !dialog.open) dialog.showModal();
  }, [info]);

  function close() {
    setInfo(null);
    setRepositoryError(false);
    void sendBridgeCommand('closeAbout').catch(() => {});
  }

  if (!info) return null;

  return <>
    <dialog ref={dialogRef} className="about-dialog" aria-labelledby="about-dialog-title" onClose={close}>
      <header className="about-dialog-header">
        <h2 id="about-dialog-title">{title}</h2>
        <form method="dialog">
          <button className="about-dialog-close" aria-label={t('licenses.close')}><UiIcon name="close" size={17} /></button>
        </form>
      </header>
      <div className="about-dialog-identity">
        <AppIcon name="profiled" size={64} />
        <p className="about-dialog-name">{info.name}</p>
        <p className="about-dialog-tagline">One desktop. Multiple setups.</p>
        {info.version ? <p className="about-dialog-version">{t('about.version', { version: info.version })}</p> : null}
      </div>
      <div className="about-dialog-links">
        {info.repositoryUrl ? <a className="about-dialog-row" href={info.repositoryUrl} onClick={event => {
          event.preventDefault();
          void sendBridgeCommand<boolean>('openAboutRepository')
            .then(opened => setRepositoryError(!opened), () => setRepositoryError(true));
        }}>
          <UiIcon name="shortcut" size={16} />
          <span>GitHub</span>
          <UiIcon name="externalLink" size={14} />
        </a> : null}
        <button type="button" className="about-dialog-row" onClick={() => setLicenseDocument('app')}>
          <UiIcon name="file" size={16} />
          <span>{t('about.appLicense')}</span>
          <span className="about-dialog-license">{info.license}</span>
          <UiIcon name="chevronRight" size={15} />
        </button>
        <button type="button" className="about-dialog-row" onClick={() => setLicenseDocument('components')}>
          <UiIcon name="launcher" size={16} />
          <span>{t('about.componentLicenses')}</span>
          <UiIcon name="chevronRight" size={15} />
        </button>
        {repositoryError ? <p className="error-line" role="alert">{t('about.repositoryError')}</p> : null}
      </div>
      {info.copyright ? <p className="about-dialog-copyright">{info.copyright}</p> : null}
      <UpdatePanel manual />
    </dialog>
    {licenseDocument ? <LicenseNotices
      source={licenseDocument === 'app' ? './app-license.html' : './licenses.html'}
      title={t(licenseDocument === 'app' ? 'about.appLicense' : 'licenses.title')}
      description={licenseDocument === 'app' ? t('about.appLicenseScope') : undefined}
      onClose={() => setLicenseDocument(null)}
    /> : null}
  </>;
}
