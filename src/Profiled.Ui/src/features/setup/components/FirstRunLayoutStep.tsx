import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { DisplayLayoutSnapshot } from '../../../bridge/contracts';
import { sendBridgeCommand } from '../../../bridge/webViewBridge';
import { IconBadge, PageHeader } from '../../../shared/ui/UiPrimitives';
import { activeLayoutForSetup, formatDisplayResolution } from '../../displays/displayTopology';
import { computeTopologyBounds, rectFromPosition } from '../../displays/geometry';

export function FirstRunLayoutStep({ layout, canRead, disabled, onCapture, detected, editing, onEdit, editor }: {
  layout: DisplayLayoutSnapshot | null;
  canRead: boolean;
  disabled: boolean;
  onCapture: (layout: DisplayLayoutSnapshot) => void;
  detected: boolean;
  editing: boolean;
  onEdit: () => void;
  editor: ReactNode;
}) {
  const { t } = useTranslation();
  const [readFailed, setReadFailed] = useState(false);
  const [readAttempt, setReadAttempt] = useState(0);
  const hasLayout = layout !== null;

  useEffect(() => {
    if (hasLayout || editing || !canRead) return;
    let cancelled = false;
    void sendBridgeCommand<DisplayLayoutSnapshot>('captureDisplayLayout')
      .then(snapshot => {
        if (cancelled) return;
        const active = activeLayoutForSetup(snapshot);
        if (active) onCapture(active);
        else setReadFailed(true);
      })
      .catch(() => { if (!cancelled) setReadFailed(true); });
    return () => { cancelled = true; };
  }, [canRead, editing, hasLayout, onCapture, readAttempt]);

  const active = layout?.displays.filter(display => display.isActive) ?? [];
  const screens = active.map((display, index) => ({
    display,
    name: display.identity.friendlyName || t('profile.displayUnknown'),
    resolution: formatDisplayResolution(display, t),
    number: index + 1,
    rect: rectFromPosition(display.positionX, display.positionY, display.width, display.height)
  })).sort((a, b) => a.rect.left - b.rect.left || a.rect.top - b.rect.top);
  const bounds = computeTopologyBounds(screens.map(screen => screen.rect));
  const hasPreview = screens.length > 0;
  const isValid = layout !== null && activeLayoutForSetup(layout) !== null;
  const aspectRatio = bounds.width / bounds.height;

  return <div className={`first-run-layout ${editing ? 'first-run-layout--editing' : 'first-run-layout--review'}`}>
    <div className="first-run-heading">
      <PageHeader
        title={t(editing ? 'setup.firstRunLayoutEditTitle' : 'setup.firstRunLayoutTitle')}
        description={t(editing ? 'setup.firstRunLayoutEditDescription' : 'setup.firstRunLayoutDescription')}
      />
    </div>
    {editing ? editor :
      <section className="first-run-display-review" aria-labelledby="return-layout-summary">
        <header className="first-run-layout-summary">
          <div className="first-run-layout-status">
            <IconBadge name={isValid ? 'check' : 'display'} size={18} className="panel-leading-icon" />
            <h3 id="return-layout-summary">{t(isValid ? detected ? 'setup.firstRunLayoutDetected' : 'setup.firstRunLayoutReady' : 'setup.firstRunLayoutReview')}</h3>
          </div>
          <button type="button" className="secondary-button" disabled={disabled || (!hasLayout && !readFailed)} onClick={onEdit}>{t('setup.changeLayout')}</button>
        </header>
        {hasPreview ?
          <div className="first-run-monitor-stage">
            <div className="first-run-monitor-plan" role="list" aria-label={t('setup.firstRunLayoutScreens')} style={{ aspectRatio, maxWidth: `${100 * aspectRatio}cqh` }}>
              {screens.map(({ display, name, resolution, number, rect }) => <div role="listitem" key={number} className={`first-run-map-screen${display.isPrimary ? ' is-primary' : ''}`} style={{
                left: `${100 * (rect.left - bounds.minX) / bounds.width}%`,
                top: `${100 * (rect.top - bounds.minY) / bounds.height}%`,
                width: `${100 * rect.width / bounds.width}%`,
                height: `${100 * rect.height / bounds.height}%`
              }}>
                <span className="first-run-map-number">{number}</span>
                <div className="first-run-map-label" style={{
                  '--name-length': Array.from(name.replace(/[MW@%ÆŒ\u{3000}-\u{10FFFF}]/giu, 'MM')).length,
                  '--resolution-length': Array.from(resolution).length
                } as CSSProperties}>
                  <strong>{name}</strong><small>{resolution}</small>
                </div>
                {display.isPrimary ? <small className="first-run-primary-label">{t('profile.topologyPrimary')}</small> : null}
              </div>)}
            </div>
          </div>
        : <div className="first-run-review-empty">
          <p className={readFailed ? 'error-line' : 'operation-line'} role={readFailed ? 'alert' : 'status'}>
            {t(hasLayout ? 'setup.firstRunLayoutInvalid' : readFailed ? 'setup.layoutReadFailed' : 'setup.layoutReading')}
          </p>
          {readFailed && !hasLayout ? <button type="button" className="secondary-button" disabled={!canRead || disabled} onClick={() => {
            setReadFailed(false);
            setReadAttempt(attempt => attempt + 1);
          }}>{t('setup.retryLayout')}</button> : null}
        </div>}
        {hasPreview && !isValid ? <p className="error-line first-run-review-warning" role="alert">{t('setup.firstRunLayoutInvalid')}</p> : null}
      </section>}
  </div>;
}
