import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { AppStatus, DisplayLayoutSnapshot, ProfileDisplayIssue } from '../../bridge/contracts';
import { UiIcon, type UiIconName } from '../../shared/ui/UiPrimitives';

import type { Profile } from '../profiles/profileModel';
import type { SettingsStepId } from '../setup/setupFlow';
import { ProfileItemIcon, useProfileItemIcons } from '../../shared/ui/ProfileItemIcon';
import { MotionDialog } from '../../shared/ui/MotionDialog';
import { getProfileItems } from './ProfileItems';
import { ProfileDisplayPreview } from './ProfileDisplayPreview';
import { DashboardProfileSettings } from './DashboardProfileSettings';
import { LiveSessionStatus } from './LiveSessionStatus';
import { UpdatePanel, useUpdate } from '../../app/Updates';

const profilePreviewItemCount = 3;
type ModeCommand = 'activateSelectedProfile' | 'activateProfile' | 'enterWorkMode';
export type DashboardScrollPosition = { frame: number; workspace: number; profiles: number };

export type DashboardPageProps = {
  status: AppStatus;
  workModeLayout: DisplayLayoutSnapshot | null;
  enabledRestoreOptionCount: number;
  gamingProfiles: Profile[];
  activeProfileName: string | null;
  selectedProfileName: string;
  globalWorkModeHotkey: string;
  isModeSwitching: boolean;
  isRemovingProfile: boolean;
  message: string;
  hasError: boolean;
  displayFailure: { profileName: string; issue: ProfileDisplayIssue; message: string } | null;
  runModeCommand: (command: ModeCommand, saveBeforeRun?: boolean, payload?: unknown) => Promise<void>;
  deleteSelectedProfile: () => Promise<void>;
  selectProfile: (profileName: string) => void;
  createProfile: () => void;
  editSettings: (stepId: SettingsStepId, profileName?: string) => void;
  scrollMemory?: RefObject<DashboardScrollPosition | null>;
};

export function DashboardPage({
  status,
  workModeLayout,
  enabledRestoreOptionCount,
  gamingProfiles,
  activeProfileName,
  selectedProfileName,
  globalWorkModeHotkey,
  isModeSwitching,
  isRemovingProfile,
  message,
  hasError,
  displayFailure,
  runModeCommand,
  deleteSelectedProfile,
  selectProfile,
  createProfile,
  editSettings,
  scrollMemory
}: DashboardPageProps) {
  const { t } = useTranslation();
  const frameRef = useRef<HTMLElement>(null);
  const updateDialog = useRef<HTMLDialogElement>(null);
  const { status: update } = useUpdate();
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame || !scrollMemory) return;
    const workspace = frame.querySelector('.dashboard-scroll');
    const profiles = frame.querySelector('.dashboard-profile-list');
    const position = scrollMemory.current;
    if (position) {
      frame.scrollTop = position.frame;
      if (workspace) workspace.scrollTop = position.workspace;
      if (profiles) profiles.scrollTop = position.profiles;
    }
    return () => {
      scrollMemory.current = { frame: frame.scrollTop, workspace: workspace?.scrollTop ?? 0, profiles: profiles?.scrollTop ?? 0 };
    };
  }, [scrollMemory]);
  const [showDeleteProfileDialog, setShowDeleteProfileDialog] = useState(false);
  const selectedProfile = gamingProfiles.find(profile => profile.name === (selectedProfileName || activeProfileName)) ?? gamingProfiles[0];
  const profileKey = selectedProfile?.id ?? selectedProfile?.name;
  const profileItems = useMemo(() => new Map(gamingProfiles.map(profile => {
    const items = getProfileItems(profile);
    const preview = items.slice(0, profilePreviewItemCount);
    const firstFile = items.find(item => item.kind === 'file');
    if (firstFile && !preview.some(item => item.kind === 'file')) preview[profilePreviewItemCount - 1] = firstFile;
    return [profile, { items, preview }];
  })), [gamingProfiles]);
  const selectedItems = selectedProfile ? profileItems.get(selectedProfile)?.items ?? [] : [];
  const itemPaths = useMemo(() => {
    const visibleItems = [...profileItems.values()].flatMap(({ preview }) => preview);
    const selected = selectedProfile ? profileItems.get(selectedProfile)?.items ?? [] : [];
    return [...new Set([...visibleItems, ...selected]
      .filter(item => item.kind !== 'launcher')
      .map(item => item.location))];
  }, [profileItems, selectedProfile]);
  const itemIcons = useProfileItemIcons(itemPaths, 'getProfileItemIcons');
  const runtimeActiveProfileName = status.activeProfileName;
  const isActionBusy = isModeSwitching || isRemovingProfile;
  const savedScreenCount = countScreens(workModeLayout);
  const selectedFailure = displayFailure?.profileName === selectedProfile?.name ? displayFailure : null;
  const visibleMessage = message !== selectedFailure?.message && (hasError || (message && message !== t('setup.ready'))) ? message : null;

  return (
    <main className="app-shell dashboard-shell">
      <section className="dashboard-frame" aria-labelledby="app-title" ref={frameRef}>
        <aside className="dashboard-navigation" aria-label={t('app.globalSettings')}>
          <LiveSessionStatus status={status} canStartProfile={Boolean(selectedProfile) && !isActionBusy && !selectedFailure}
            isModeSwitching={isModeSwitching} onEnd={() => runModeCommand('enterWorkMode')} />
          <nav className="dashboard-nav-group dashboard-nav-return" aria-labelledby="return-settings-title">
            <h2 id="return-settings-title" className="dashboard-sidebar-caption">{t('setup.returnSection')}</h2>
            <DashboardNavRow icon="display" label={t('globalSection.workDisplays')} detail={savedScreenCount > 0 ? savedScreenCount : undefined} onClick={() => editSettings('work-display')} />
            <DashboardNavRow icon="refresh" label={t('globalSection.workBehaviour')}
              detail={enabledRestoreOptionCount}
              accessibleLabel={`${t('globalSection.workBehaviour')} · ${t('dashboard.enabledRestoreOptions', { count: enabledRestoreOptionCount })}`}
              onClick={() => editSettings('work-behaviour')} />
            <DashboardNavRow icon="keyboard" label={t('dashboard.returnShortcut')}
              accessibleLabel={globalWorkModeHotkey ? [t('globalSection.workShortcuts'), globalWorkModeHotkey].join(' · ') : t('globalSection.workShortcuts')}
              detail={globalWorkModeHotkey ? <kbd title={globalWorkModeHotkey}>{globalWorkModeHotkey}</kbd> : undefined}
              onClick={() => editSettings('work-shortcuts')} />
          </nav>
          <nav className="dashboard-nav-group dashboard-nav-settings" aria-label={t('app.globalSettings')}>
            {update.version ? <DashboardNavRow icon="refresh" label={t('update.available')} detail={update.version}
              onClick={() => updateDialog.current?.showModal()} /> : null}
            <DashboardNavRow icon="settings" label={t('globalSection.appBehaviour')} onClick={() => editSettings('app-behaviour')} />
          </nav>
        </aside>
        <dialog ref={updateDialog} className="about-dialog" aria-labelledby="dashboard-update-title">
          <header className="about-dialog-header">
            <h2 id="dashboard-update-title">{t('update.title')}</h2>
            <form method="dialog">
              <button className="about-dialog-close" aria-label={t('licenses.close')}><UiIcon name="close" size={17} /></button>
            </form>
          </header>
          <UpdatePanel />
        </dialog>

        <div className="dashboard-content">
          <div className="dashboard-scroll">
            <div className="dashboard-workspace">
              <section className="dashboard-profile-browser" aria-labelledby="app-title">
              <header className="dashboard-title-row">
                <h1 id="app-title">{t('dashboard.profiles')}</h1>
                <button className="secondary-button dashboard-add-profile" type="button" onClick={createProfile} disabled={isRemovingProfile}><UiIcon name="plus" size={17} />{t('dashboard.addProfile')}</button>
              </header>
              {gamingProfiles.length > 0 ? <ul className="dashboard-profile-list" aria-label={t('dashboard.profiles')}>
                {gamingProfiles.map(profile => {
                  const screenCount = countScreens(profile.layout);
                  const { items = [], preview = [] } = profileItems.get(profile) ?? {};
                  return <li key={profile.id ?? profile.name}>
                    <button type="button" className="dashboard-profile-choice" aria-pressed={selectedProfile === profile} disabled={isActionBusy} onClick={() => selectProfile(profile.name)}>
                      <span className="dashboard-profile-identity">
                        <span className="dashboard-profile-name">{profile.name}</span>
                        {runtimeActiveProfileName === profile.name ? <span className="dashboard-active-label">{t('app.active')}</span> : null}
                      </span>
                      <span className="dashboard-profile-meta">
                        <span><UiIcon name="display" size={15} />{t('dashboard.screenCount', { count: screenCount })}</span>
                        <span>
                          {preview.length > 0 ? <span className="dashboard-profile-item-icons" aria-hidden="true">
                            {preview.map((item, index) => <span key={index} title={item.name}><ProfileItemIcon item={item} icons={itemIcons} /></span>)}
                          </span> : <UiIcon name="launcher" size={15} />}
                          {t(items.some(item => item.kind === 'file') ? 'dashboard.itemCount' : 'dashboard.applicationCount', { count: items.length })}
                        </span>
                      </span>
                    </button>
                  </li>;
                })}
              </ul> : <p className="dashboard-empty">{t('dashboard.noProfile')}</p>}
              </section>
              {selectedProfile ? <section className="dashboard-profile-detail" aria-labelledby="profile-settings-title">
                <header className="dashboard-detail-heading">
                  <div><p>{t('dashboard.profileSettings')}</p><h2 key={profileKey} id="profile-settings-title" title={selectedProfile.name}>{selectedProfile.name}</h2></div>
                  <button className="primary-button dashboard-run-profile" type="button" disabled={isActionBusy} onClick={() => runModeCommand('activateProfile', false, { profileName: selectedProfile.name })}><UiIcon name="play" size={16} />{t('dashboard.runProfile')}</button>
                </header>
                <ProfileDisplayPreview layout={selectedProfile.layout} />
                <DashboardProfileSettings key={profileKey} profile={selectedProfile} items={selectedItems} itemIcons={itemIcons}
                  disabled={isActionBusy} editSettings={editSettings} />
                <footer className="dashboard-detail-actions">
                  <button className="dashboard-delete-profile" type="button" disabled={isActionBusy} onClick={() => setShowDeleteProfileDialog(true)}><UiIcon name="trash" size={15} />{t('dashboard.deleteProfile')}</button>
                </footer>
              </section> : null}
            </div>
          </div>
          {selectedFailure ? <div className="dashboard-message dashboard-display-issue">
            <p role="alert">{t(displayIssueMessageKey(selectedFailure.issue.reason), {
              name: selectedFailure.issue.displayName || t('profile.displayUnknown')
            })}</p>
            <button className="secondary-button compact" type="button" disabled={isActionBusy} onClick={() => editSettings('gaming-display', selectedFailure.profileName)}>{t('dashboard.editDisplays')}</button>
          </div> : null}
          {visibleMessage ? <footer className="dashboard-message" role={hasError ? 'alert' : 'status'}>{visibleMessage}</footer> : null}
          <MotionDialog open={showDeleteProfileDialog} titleId="delete-profile-dialog-title">
            <h3 id="delete-profile-dialog-title">{t('dashboard.deleteDialog')}</h3>
            <p>{t('dashboard.deleteDialogConfirm', { name: selectedProfile ? selectedProfile.name : '' })}</p>
            <div className="dialog-actions">
              <button className="secondary-button" type="button" disabled={isRemovingProfile} onClick={() => setShowDeleteProfileDialog(false)}>{t('dashboard.deleteDialogCancel')}</button>
              <button className="danger-button secondary-button" type="button" disabled={isRemovingProfile} onClick={() => { void (async () => { await deleteSelectedProfile(); setShowDeleteProfileDialog(false); })(); }}><UiIcon name="trash" size={15} />{isRemovingProfile ? t('dashboard.deleteDialogDeleting') : t('dashboard.deleteDialogDelete')}</button>
            </div>
          </MotionDialog>
        </div>
      </section>
    </main>
  );
}

type DashboardNavRowProps = {
  icon: UiIconName;
  label: string;
  accessibleLabel?: string;
  detail?: ReactNode;
  onClick: () => void;
};

function DashboardNavRow({ icon, label, accessibleLabel, detail, onClick }: DashboardNavRowProps) {
  return (
    <button type="button" className="dashboard-nav-row" aria-label={accessibleLabel} onClick={onClick}>
      <UiIcon name={icon} size={17} className="dashboard-nav-icon" />
      <span className="dashboard-nav-label">{label}</span>
      {detail === undefined ? null : <span className="dashboard-nav-meta">{detail}</span>}
      <UiIcon name="chevronRight" size={14} className="dashboard-nav-chevron" />
    </button>
  );
}

function displayIssueMessageKey(reason: string) {
  switch (reason) {
    case 'PhysicalTargetMissing': return 'dashboard.displayIssueMissing';
    case 'AmbiguousIdentity': return 'dashboard.displayIssueAmbiguous';
    case 'ExpectedModeUnavailable':
    case 'InvalidExpectedMode':
    case 'CapabilityBelowBestKnown': return 'dashboard.displayIssueMode';
    default: return 'dashboard.displayIssueUnverified';
  }
}

function countScreens(layout: DisplayLayoutSnapshot | null) {
  return layout?.displays.filter(display => display.isActive).length ?? 0;
}
