import { useTranslation } from 'react-i18next';
import { SettingRow } from '../../../shared/ui/SettingRow';
import { SettingsSection } from '../../../shared/ui/SettingsSection';
import { PageHeader } from '../../../shared/ui/UiPrimitives';

type WorkBehaviour = {
  closeLauncher: boolean;
  showTaskbars: boolean;
  showDesktopIcons: boolean;
  doNotMinimizeWindows: boolean;
};

export function WorkBehaviourStep({
  stepNumber,
  behaviour,
  setBehaviour
}: {
  stepNumber: number;
  behaviour: WorkBehaviour;
  setBehaviour: (behaviour: WorkBehaviour) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="wizard-copy">
      <PageHeader category="restore" eyebrow={`${t('setup.step')} ${stepNumber}`} title={t('globalSection.workBehaviour')} description={t('behaviour.workDescription')} />
      <div className="settings-category-list">
        <SettingsSection title={t('behaviour.launcher')}>
          <SettingRow icon="launcher" title={t('behaviour.closeLauncher')} description={t('behaviour.closeLauncherDescription')} checked={behaviour.closeLauncher} onChange={(value) => setBehaviour({ ...behaviour, closeLauncher: value })} />
        </SettingsSection>
        <SettingsSection title={t('behaviour.desktop')}>
          <SettingRow icon="taskbar" title={t('behaviour.showTaskbars')} checked={behaviour.showTaskbars} onChange={(value) => setBehaviour({ ...behaviour, showTaskbars: value })} />
          <SettingRow icon="desktop" title={t('behaviour.showDesktopIcons')} checked={behaviour.showDesktopIcons} onChange={(value) => setBehaviour({ ...behaviour, showDesktopIcons: value })} />
        </SettingsSection>
        <SettingsSection title={t('behaviour.windows')}>
          <SettingRow icon="foreground" title={t('behaviour.restoreOpenWindows')} description={t('behaviour.restoreOpenWindowsDescription')} checked={behaviour.doNotMinimizeWindows} onChange={(value) => setBehaviour({ ...behaviour, doNotMinimizeWindows: value })} />
        </SettingsSection>
      </div>
    </div>
  );
}
