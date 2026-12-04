import { useTranslation } from 'react-i18next';
import { LANGUAGE_LABELS, type SupportedLanguage } from '../../../i18n/language';
import { PageHeader, UiIcon } from '../../../shared/ui/UiPrimitives';
import { AppIcon } from '../../../shared/ui/AppIcon';
import type { FirstRunOptionalStep } from '../setupFlow';

const optionalSections = [
  { step: 'work-shortcuts', icon: 'shortcuts', title: 'setup.firstRunShortcuts', description: 'setup.firstRunShortcutsPurpose' },
  { step: 'app-behaviour', icon: 'settings', title: 'setup.appBehaviour', description: 'setup.firstRunGeneralPurpose' },
] as const;

export function FirstRunSummaryStep({ language, displayCount, disabled, onOpen }: {
  language: SupportedLanguage;
  displayCount: number;
  disabled: boolean;
  onOpen: (step: FirstRunOptionalStep) => void;
}) {
  const { t } = useTranslation();

  return <div className="first-run-summary">
    <PageHeader eyebrow={t('setup.firstRun')} category="profiled" iconSize={44} title={t('setup.firstRunReadyTitle')} description={t('setup.firstRunReadyDescription')} />
    <section className="first-run-summary-panel" aria-labelledby="first-run-basics-heading">
      <h3 id="first-run-basics-heading">{t('setup.firstRunBasics')}</h3>
      <dl className="first-run-summary-details">
        <div><dt>{t('language.selectorLabel')}</dt><dd>{LANGUAGE_LABELS[language]}</dd></div>
        <div><dt>{t('setup.firstRunDisplays')}</dt><dd>{t('dashboard.screenCount', { count: displayCount })}</dd></div>
      </dl>
      <section className="first-run-summary-options" aria-labelledby="first-run-options-heading">
        <h3 id="first-run-options-heading">{t('setup.firstRunOptionalSettings')}</h3>
        {optionalSections.map(({ step, icon, title, description }) => <button
          key={step}
          className="first-run-summary-option"
          data-first-run-option={step}
          type="button"
          disabled={disabled}
          aria-labelledby={`${step}-option-title`}
          aria-describedby={`${step}-option-description`}
          onClick={() => onOpen(step)}
        >
          <AppIcon name={icon} size={28} className="first-run-option-icon" />
          <span className="first-run-option-label">
            <strong id={`${step}-option-title`}>{t(title)}</strong>
            <span id={`${step}-option-description`}>{t(description)}</span>
          </span>
          <UiIcon name="chevronRight" size={16} />
        </button>)}
      </section>
    </section>
  </div>;
}
