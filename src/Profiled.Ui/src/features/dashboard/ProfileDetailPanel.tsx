import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ProfileItemIcon, type ProfileItem } from '../../shared/ui/ProfileItemIcon';
import { UiIcon, type UiIconName } from '../../shared/ui/UiPrimitives';
import { AppIcon, type AppIconName } from '../../shared/ui/AppIcon';
import type { Profile } from '../profiles/profileModel';
import type { SettingsStepId } from '../setup/setupFlow';
import { formatControllerShortcutButtons } from '../shortcuts/controllers';
import { useLastControllerFamily } from '../../controllerFamilyMemory';
import { getControllerButtonDisplayName } from '../../controllerDisplayMapper';
import { ControllerButtonGlyph } from '../../shared/ui/ControllerButtonGlyph';
import { enabledDesktopActions, profileSectionSteps, type DesktopActionKey, type ProfileSection } from './dashboardModel';
import { ProfileDisplayPreview } from './ProfileDisplayPreview';

type Section = ProfileSection;
type PreviewTab = Section;

// Each section is a tab over the preview; a double-click on the tab, or the pencil beside the heading, opens its editor.
const sections = [
  ['displays', 'displays', 'dashboard.summaryScreen', profileSectionSteps.displays],
  ['applications', 'applications', 'dashboard.summaryLauncher', profileSectionSteps.applications],
  ['desktop', 'desktop-changes', 'dashboard.summaryBehaviour', profileSectionSteps.desktop],
  ['shortcuts', 'shortcuts', 'dashboard.summaryShortcuts', profileSectionSteps.shortcuts]
] as const satisfies ReadonlyArray<readonly [Section, AppIconName, string, SettingsStepId]>;

// The Displays tab (the default) shows the real display layout.
const previewTabs: ReadonlyArray<readonly [PreviewTab, AppIconName, string]> = sections.map(([id, icon, label]) => [id, icon, label] as const);

const desktopActionDetails: Record<DesktopActionKey, [string, UiIconName, string?]> = {
  closeVisibleWindows: ['behaviour.closeVisibleWindows', 'windowClose', 'behaviour.closeVisibleWindowsDescription'],
  minimizeRemainingWindows: ['behaviour.minimizeRemainingWindows', 'windowMinimize', 'behaviour.minimizeRemainingWindowsDescription'],
  hideTaskbar: ['behaviour.hideTaskbar', 'taskbar'],
  hideDesktopIcons: ['behaviour.hideDesktopIcons', 'desktopOff'],
  hideCursor: ['behaviour.hideCursor', 'cursorOff'],
  moveCursorToCorner: ['behaviour.moveCursorToCorner', 'cursor']
};

// The same categories and order as the behaviour editor.
const desktopActionGroups: ReadonlyArray<readonly [string, ReadonlyArray<DesktopActionKey>]> = [
  ['behaviour.desktop', ['hideDesktopIcons', 'hideTaskbar', 'moveCursorToCorner', 'hideCursor']],
  ['behaviour.windows', ['closeVisibleWindows', 'minimizeRemainingWindows']]
];

type Props = {
  profile: Profile;
  items: ProfileItem[];
  itemIcons: ReadonlyMap<string, string>;
  disabled: boolean;
  canEditDetails: boolean;
  lastEdited: string | null;
  onRun: () => void;
  onEditDetails: () => void;
  onDelete: () => void;
  editSettings: (step: SettingsStepId) => void;
  /** The open tab, kept by the app so the dashboard returns to the section last viewed or edited. */
  tab?: PreviewTab;
  onTabChange?: (tab: PreviewTab) => void;
};

export function ProfileDetailPanel({ profile, items, itemIcons, disabled, canEditDetails, lastEdited, onRun, onEditDetails, onDelete, editSettings, tab: keptTab, onTabChange }: Props) {
  const { t } = useTranslation();
  const [ownTab, setOwnTab] = useState<PreviewTab>(keptTab ?? 'displays');
  const tab = keptTab ?? ownTab;
  const setTab = (id: PreviewTab) => {
    setOwnTab(id);
    onTabChange?.(id);
  };
  const previewTitle = tab === 'displays' ? t('dashboard.displayLayout') : t(previewTabs.find(([id]) => id === tab)![2]);
  const tabRefs = useRef(new Map<PreviewTab, HTMLButtonElement>());
  const editStep = sections.find(([id]) => id === tab)![3];
  const sectionLabel = t(previewTabs.find(([id]) => id === tab)![2]);

  function editSection(id: PreviewTab) {
    if (disabled) return;
    editSettings(sections.find(([section]) => section === id)![3]);
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const index = previewTabs.findIndex(([id]) => id === tab);
    const next = event.key === 'ArrowRight' ? (index + 1) % previewTabs.length
      : event.key === 'ArrowLeft' ? (index - 1 + previewTabs.length) % previewTabs.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? previewTabs.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    const [id] = previewTabs[next];
    setTab(id);
    tabRefs.current.get(id)?.focus();
  }

  return <section className="pd-detail" aria-labelledby="profile-settings-title">
    <header className="pd-detail-header">
      <div className="pd-detail-title">
        <p className="pd-caption">{t('dashboard.profileSettings')}</p>
        <div className="pd-detail-name-row">
          <h2 id="profile-settings-title" title={profile.name}>{profile.name}</h2>
          <button type="button" className="pd-icon-button pd-icon-button--raised" onClick={onEditDetails} disabled={disabled || !canEditDetails}
            aria-label={t('dashboard.editDialog.open')} title={canEditDetails ? t('dashboard.editDialog.open') : t('dashboard.editDialog.runningProfile')}>
            <UiIcon name="pencil" size={18} />
          </button>
        </div>
      </div>
      <button className="primary-button pd-run" type="button" disabled={disabled} onClick={onRun}>
        <UiIcon name="play" size={18} />{t('dashboard.runProfile')}
      </button>
    </header>

    <div className="pd-detail-body">
      <section className="pd-layout-card" aria-label={t('dashboard.tabs.label')}>
        <div className="pd-tabs" role="tablist" aria-label={t('dashboard.tabs.label')}>
          {previewTabs.map(([id, icon, label]) => <button key={id} type="button" role="tab" id={`profile-tab-${id}`}
            ref={node => { if (node) tabRefs.current.set(id, node); else tabRefs.current.delete(id); }}
            aria-selected={tab === id} aria-controls="profile-tab-panel" tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)} onDoubleClick={() => editSection(id)} onKeyDown={onTabKeyDown}
            title={disabled ? undefined : t('dashboard.tabs.doubleClickHint')}>
            <AppIcon name={icon} size={20} /><span>{t(label)}</span>
          </button>)}
        </div>
        <div className="pd-preview">
        <div className="pd-preview-head">
          <h3 className="pd-preview-title" id="profile-preview-title"><AppIcon name={previewTabs.find(([id]) => id === tab)![1]} size={28} className="pd-preview-icon" />{previewTitle}</h3>
          <button type="button" className="secondary-button pd-edit-section" disabled={disabled} onClick={() => editSettings(editStep)}
            aria-label={t('dashboard.editSectionAction', { section: sectionLabel })} title={t('dashboard.editSectionAction', { section: sectionLabel })}>
            <UiIcon name="pencil" size={16} /><span className="pd-edit-section-label">{t('dashboard.edit')}</span>
          </button>
        </div>
        <div className="pd-tab-panel" role="tabpanel" id="profile-tab-panel" aria-labelledby={`profile-tab-${tab}`}>
          {tab === 'displays' ? <ProfileDisplayPreview layout={profile.layout} topology={profile.displayTopology} />
              : tab === 'applications' ? <DetailList empty={t('dashboard.contextNoItems')} rows={items.map(item => ({
                icon: <ProfileItemIcon item={item} icons={itemIcons} size={20} />, label: item.name,
                detail: item.kind === 'launcher' ? undefined : item.location
              }))} />
                : tab === 'desktop' ? <DesktopActionList profile={profile} />
                  : <ShortcutList profile={profile} />}
        </div>
        </div>
      </section>

      <footer className="pd-detail-footer">
        <button className="danger-button pd-delete" type="button" disabled={disabled} onClick={onDelete}>
          <UiIcon name="trash" size={16} />{t('dashboard.deleteProfile')}
        </button>
        {lastEdited ? <p className="pd-last-edited">{t('dashboard.lastEdited', { when: lastEdited })}</p> : null}
      </footer>
    </div>
  </section>;
}

function DetailList({ rows, empty }: { rows: { icon: ReactNode; label: string; detail?: string }[]; empty: string }) {
  if (rows.length === 0) return <p className="pd-empty">{empty}</p>;
  return <ul className="pd-detail-list">
    {rows.map((row, index) => <li key={index}>
      <span className="pd-detail-list-icon">{row.icon}</span>
      <span className="pd-detail-list-text"><span>{row.label}</span>{row.detail ? <small title={row.detail}>{row.detail}</small> : null}</span>
    </li>)}
  </ul>;
}

function DesktopActionList({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const enabled = new Set(enabledDesktopActions(profile));
  const groups = desktopActionGroups
    .map(([title, keys]) => [title, keys.filter(key => enabled.has(key))] as const)
    .filter(([, keys]) => keys.length > 0);
  if (groups.length === 0) return <p className="pd-empty">{t('dashboard.contextNoDesktopActions')}</p>;
  return <div className="pd-detail-groups">
    {groups.map(([title, keys]) => <section key={title} className="pd-detail-group" aria-label={t(title)}>
      <h4 className="pd-detail-group-title">{t(title)}</h4>
      <DetailList empty="" rows={keys.map(key => {
        const [label, icon, description] = desktopActionDetails[key];
        return { icon: <UiIcon name={icon} size={18} />, label: t(label), detail: description ? t(description) : undefined };
      })} />
    </section>)}
  </div>;
}

function ShortcutList({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const keyboard = profile.hotkeys.enterProfile.trim();
  const controller = profile.controllerShortcut;
  const controllerFamily = useLastControllerFamily();
  const buttons = controller ? formatControllerShortcutButtons(controller.buttons, controllerFamily) : '';
  const seconds = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 }).format((controller?.holdDurationMs ?? 0) / 1000);
  return <ul className="pd-detail-list">
    <li>
      <span className="pd-detail-list-icon"><UiIcon name="keyboard" size={18} /></span>
      <span className="pd-detail-list-text"><span>{t('dashboard.shortcuts.keyboard')}</span></span>
      {keyboard ? <kbd>{keyboard}</kbd> : <small className="pd-muted">{t('app.missingHotkey')}</small>}
    </li>
    <li>
      <span className="pd-detail-list-icon"><UiIcon name="controller" size={18} /></span>
      <span className="pd-detail-list-text"><span>{t('dashboard.shortcuts.controller')}</span></span>
      {controller && buttons
        ? <span className="pd-controller-combo" aria-label={t('dashboard.contextControllerShortcut', { buttons, seconds })}>
          <kbd aria-hidden>{controller.buttons.map((button, index) => <span className="pd-controller-button" key={button}>
            {index > 0 && <span className="pd-controller-plus">+</span>}
            <ControllerButtonGlyph button={button} family={controllerFamily} size={15} />
            <span>{getControllerButtonDisplayName(button, controllerFamily)}</span>
          </span>)}</kbd>
          <small aria-hidden>{t('dashboard.controllerHold', { seconds })}</small>
        </span>
        : <small className="pd-muted">{t('app.missingHotkey')}</small>}
    </li>
  </ul>;
}
