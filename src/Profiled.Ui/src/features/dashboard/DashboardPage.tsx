import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { AppStatus, DisplayLayoutSnapshot, ProfileDisplayIssue } from '../../bridge/contracts';
import { UiIcon, type UiIconName } from '../../shared/ui/UiPrimitives';

import type { Profile } from '../profiles/profileModel';
import type { SettingsStepId } from '../setup/setupFlow';
import { ProfileItemIcon, useProfileItemIcons } from '../../shared/ui/ProfileItemIcon';
import { MotionDialog } from '../../shared/ui/MotionDialog';
import { getProfileItems } from './ProfileItems';
import { LiveSessionStatus } from './LiveSessionStatus';
import { UpdatePanel, useUpdate } from '../../app/Updates';
import { countActiveDisplays, formatDashboardTimestamp, type ProfileSection } from './dashboardModel';
import { ProfileDetailPanel } from './ProfileDetailPanel';
import { AppIcon, type AppIconName } from '../../shared/ui/AppIcon';
import landscape from '../../assets/sidebar-landscape.svg';
import { EditProfileDialog } from './ProfileDialogs';

// A card shows up to three application icons, then "+N" when the profile has more items.
const profileRowIconCount = 3;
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
  displayFailure: { profileName: string; issue: ProfileDisplayIssue; message: string } | null;
  runModeCommand: (command: ModeCommand, saveBeforeRun?: boolean, payload?: unknown) => Promise<void>;
  deleteSelectedProfile: () => Promise<void>;
  updateProfileDetails: (originalName: string, name: string) => Promise<string | null>;
  selectProfile: (profileName: string) => void;
  createProfile: () => void;
  editSettings: (stepId: SettingsStepId, profileName?: string) => void;
  scrollMemory?: RefObject<DashboardScrollPosition | null>;
  /** The profile section open on the dashboard: the one last viewed here or last open in the profile editor. */
  profileSection?: ProfileSection;
  onProfileSectionChange?: (section: ProfileSection) => void;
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
  displayFailure,
  runModeCommand,
  deleteSelectedProfile,
  updateProfileDetails,
  selectProfile,
  createProfile,
  editSettings,
  scrollMemory,
  profileSection,
  onProfileSectionChange
}: DashboardPageProps) {
  const { t, i18n } = useTranslation();
  const frameRef = useRef<HTMLElement>(null);
  const updateDialog = useRef<HTMLDialogElement>(null);
  const { status: update } = useUpdate();
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame || !scrollMemory) return;
    const workspace = frame.querySelector('.pd-workspace');
    const profiles = frame.querySelector('.pd-profile-list');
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
  const [showEditProfileDialog, setShowEditProfileDialog] = useState(false);
  const [query, setQuery] = useState('');
  const selectedProfile = gamingProfiles.find(profile => profile.name === (selectedProfileName || activeProfileName)) ?? gamingProfiles[0];
  const profileItems = useMemo(() => new Map(gamingProfiles.map(profile => [profile, getProfileItems(profile)])), [gamingProfiles]);
  const selectedItems = useMemo(() => selectedProfile ? profileItems.get(selectedProfile) ?? [] : [], [profileItems, selectedProfile]);
  const itemPaths = useMemo(() => {
    const visibleItems = [...profileItems.values()].flatMap(items => items.slice(0, profileRowIconCount));
    return [...new Set([...visibleItems, ...selectedItems]
      .filter(item => item.kind !== 'launcher')
      .map(item => item.location))];
  }, [profileItems, selectedItems]);
  const itemIcons = useProfileItemIcons(itemPaths, 'getProfileItemIcons');
  const runtimeActiveProfileName = status.activeProfileName;
  const isActionBusy = isModeSwitching || isRemovingProfile;
  const savedScreenCount = countActiveDisplays(workModeLayout);
  const selectedFailure = displayFailure?.profileName === selectedProfile?.name ? displayFailure : null;
  const trimmedQuery = query.trim().toLocaleLowerCase();
  const visibleProfiles = trimmedQuery ? gamingProfiles.filter(profile => profile.name.toLocaleLowerCase().includes(trimmedQuery)) : gamingProfiles;
  const selectedIsRunning = Boolean(selectedProfile && runtimeActiveProfileName?.toLowerCase() === selectedProfile.name.toLowerCase());
  const formatTimestamp = (value: string | null | undefined) => formatDashboardTimestamp(value, new Date(), i18n.resolvedLanguage, {
    today: time => t('dashboard.time.today', { time }),
    yesterday: time => t('dashboard.time.yesterday', { time }),
    other: (date, time) => t('dashboard.time.other', { date, time })
  });

  return (
    <main className="app-shell pd-shell">
      <section className="pd-frame" aria-labelledby="app-title" ref={frameRef}>
        <aside className="pd-sidebar" aria-label={t('app.globalSettings')}>
          <LiveSessionStatus status={status} canStartProfile={Boolean(selectedProfile) && !isActionBusy && !selectedFailure}
            isModeSwitching={isModeSwitching} onEnd={() => runModeCommand('enterWorkMode')} />
          <nav className="pd-nav" aria-labelledby="return-settings-title">
            <h2 id="return-settings-title" className="pd-sidebar-caption">{t('setup.returnSection')}</h2>
            <NavRow category="displays" label={t('globalSection.workDisplays')} detail={savedScreenCount > 0 ? <span className="pd-badge">{savedScreenCount}</span> : undefined}
              onClick={() => editSettings('work-display')} />
            <NavRow category="restore" label={t('globalSection.workBehaviour')}
              detail={<span className="pd-badge">{enabledRestoreOptionCount}</span>}
              accessibleLabel={`${t('globalSection.workBehaviour')} · ${t('dashboard.enabledRestoreOptions', { count: enabledRestoreOptionCount })}`}
              onClick={() => editSettings('work-behaviour')} />
            <NavRow category="shortcuts" label={t('dashboard.returnShortcut')}
              accessibleLabel={globalWorkModeHotkey ? [t('globalSection.workShortcuts'), globalWorkModeHotkey].join(' · ') : t('globalSection.workShortcuts')}
              detail={globalWorkModeHotkey ? <kbd title={globalWorkModeHotkey}>{globalWorkModeHotkey}</kbd> : undefined}
              onClick={() => editSettings('work-shortcuts')} />
          </nav>
          {update.version ? <nav className="pd-nav pd-nav-update" aria-label={t('update.title')}>
            <NavRow icon="refresh" label={t('update.available')} description={t('update.version', { version: update.version })} chevron
              onClick={() => updateDialog.current?.showModal()} />
          </nav> : null}
          <div className="pd-landscape" aria-hidden="true"><img src={landscape} alt="" draggable={false} /></div>
          <nav className="pd-nav pd-nav-settings" aria-label={t('app.globalSettings')}>
            <NavRow category="settings" label={t('globalSection.appBehaviour')} chevron onClick={() => editSettings('app-behaviour')} />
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

        <div className="pd-content">
          <div className="pd-workspace">
            <section className="pd-profiles" aria-labelledby="app-title">
              <header className="pd-profiles-header">
                <h1 id="app-title">{t('dashboard.profiles')}</h1>
                <span className="pd-heading-mark" aria-hidden="true" />
                <button className="secondary-button pd-add-profile" type="button" onClick={createProfile} disabled={isRemovingProfile}
                  aria-label={t('dashboard.addProfile')} title={t('dashboard.addProfile')}>
                  <UiIcon name="plus" size={17} /><span className="pd-add-profile-label">{t('dashboard.addProfile')}</span>
                </button>
              </header>
              {gamingProfiles.length > 0 ? <label className="pd-search">
                <UiIcon name="search" size={18} />
                <input type="search" value={query} placeholder={t('dashboard.searchProfiles')} aria-label={t('dashboard.searchProfiles')}
                  onChange={event => setQuery(event.target.value)}
                  onKeyDown={event => { if (event.key === 'Escape' && query) { event.preventDefault(); setQuery(''); } }} />
              </label> : null}
              {visibleProfiles.length > 0 ? <div className="pd-profile-frame">
                <span className="pd-profile-frame-guides" aria-hidden="true" />
                <span className="pd-profile-frame-corners" aria-hidden="true" />
                <span className="pd-profile-frame-mark" aria-hidden="true" />
                <ul className="pd-profile-list" aria-label={t('dashboard.profiles')}>
                {visibleProfiles.map(profile => {
                  const items = profileItems.get(profile) ?? [];
                  const icons = items.slice(0, profileRowIconCount);
                  const isRunning = runtimeActiveProfileName === profile.name;
                  return <li key={profile.id ?? profile.name}>
                    <button type="button" className="pd-profile-row" aria-pressed={selectedProfile === profile} disabled={isActionBusy}
                      data-running={isRunning || undefined} onClick={() => selectProfile(profile.name)}>
                      {/* Decoration only: surfaces, the diagonal accent and its dots. Absolutely placed, never part of the layout. */}
                      <span className="pd-card-art" aria-hidden="true">
                        <span className="pd-card-light" />
                        <span className="pd-card-band" />
                        <span className="pd-card-dots" />
                      </span>
                      <span className="pd-card-content">
                        <span className="pd-card-info">
                          <span className="pd-profile-name" title={profile.name}>{profile.name}</span>
                          <span className="pd-profile-meta">
                            <span className="pd-meta-item"><UiIcon name="display" size={15} /><span>{t('dashboard.screenCount', { count: countActiveDisplays(profile.layout) })}</span></span>
                            <span className="pd-meta-separator" aria-hidden="true" />
                            <span className="pd-meta-item"><UiIcon name="layout" size={15} /><span>{t(items.some(item => item.kind === 'file') ? 'dashboard.itemCount' : 'dashboard.applicationCount', { count: items.length })}</span></span>
                            {isRunning ? <span className="pd-running-badge">{t('app.active')}</span> : null}
                          </span>
                        </span>
                        <span className="pd-card-apps">
                          <span className="pd-card-mark" aria-hidden="true" />
                          {/* Up to three icons; the card's width variant decides how many show and which +N chip counts the rest. */}
                          {icons.length > 0 ? <span className="pd-profile-item-icons" title={items.map(item => item.name).join('\n')}>
                            {icons.map((item, index) => <span key={index} className="pd-dock-icon" data-index={index}><ProfileItemIcon item={item} icons={itemIcons} size={20} /></span>)}
                            {[1, 2, 3].map(shown => items.length > shown
                              ? <span key={shown} className="pd-more-items" data-shown={shown}>+{items.length - shown}</span> : null)}
                          </span> : null}
                        </span>
                      </span>
                    </button>
                  </li>;
                })}
              </ul>
              </div> : <p className="pd-empty">{gamingProfiles.length > 0 ? t('dashboard.noSearchResults', { query: query.trim() }) : t('dashboard.noProfile')}</p>}
            </section>

            {/* No key per profile: the panel stays mounted, so the display canvas animates from one layout to the next. */}
            {selectedProfile ? <ProfileDetailPanel
              profile={selectedProfile} items={selectedItems} itemIcons={itemIcons}
              disabled={isActionBusy} canEditDetails={!selectedIsRunning}
              lastEdited={formatTimestamp(selectedProfile.lastEditedAt)}
              onRun={() => runModeCommand('activateProfile', false, { profileName: selectedProfile.name })}
              onEditDetails={() => setShowEditProfileDialog(true)}
              onDelete={() => setShowDeleteProfileDialog(true)}
              editSettings={editSettings} tab={profileSection} onTabChange={onProfileSectionChange} /> : null}
          </div>
          {selectedFailure ? <div className="dashboard-message dashboard-display-issue">
            <p role="alert">{t(displayIssueMessageKey(selectedFailure.issue.reason), {
              name: selectedFailure.issue.displayName || t('profile.displayUnknown')
            })}</p>
            <button className="secondary-button compact" type="button" disabled={isActionBusy} onClick={() => editSettings('gaming-display', selectedFailure.profileName)}>{t('dashboard.editDisplays')}</button>
          </div> : null}
          <MotionDialog open={showDeleteProfileDialog} titleId="delete-profile-dialog-title">
            <h3 id="delete-profile-dialog-title">{t('dashboard.deleteDialog')}</h3>
            <p>{t('dashboard.deleteDialogConfirm', { name: selectedProfile ? selectedProfile.name : '' })}</p>
            <div className="dialog-actions">
              <button className="secondary-button" type="button" disabled={isRemovingProfile} onClick={() => setShowDeleteProfileDialog(false)}>{t('dashboard.deleteDialogCancel')}</button>
              <button className="danger-button secondary-button" type="button" disabled={isRemovingProfile} onClick={() => { void (async () => { await deleteSelectedProfile(); setShowDeleteProfileDialog(false); })(); }}><UiIcon name="trash" size={15} />{isRemovingProfile ? t('dashboard.deleteDialogDeleting') : t('dashboard.deleteDialogDelete')}</button>
            </div>
          </MotionDialog>
          {selectedProfile ? <EditProfileDialog open={showEditProfileDialog} name={selectedProfile.name}
            onCancel={() => setShowEditProfileDialog(false)}
            onSave={async name => {
              const error = await updateProfileDetails(selectedProfile.name, name);
              if (!error) setShowEditProfileDialog(false);
              return error;
            }} /> : null}
        </div>
      </section>
    </main>
  );
}

type NavRowProps = {
  /** A category from the Retro icon set, or a simple line icon for an action such as an available update. */
  category?: AppIconName;
  icon?: UiIconName;
  label: string;
  /** A second, quieter line under the label, so long labels are never cut. */
  description?: string;
  accessibleLabel?: string;
  detail?: ReactNode;
  chevron?: boolean;
  onClick: () => void;
};

function NavRow({ category, icon = 'info', label, description, accessibleLabel, detail, chevron = false, onClick }: NavRowProps) {
  return (
    <button type="button" className="pd-nav-row" aria-label={accessibleLabel} onClick={onClick}>
      {category
        ? <span className="pd-nav-icon pd-nav-icon--art" aria-hidden="true"><AppIcon name={category} size={26} /></span>
        : <span className="pd-nav-icon" aria-hidden="true"><UiIcon name={icon} size={20} /></span>}
      {description
        ? <span className="pd-nav-label pd-nav-label--stack"><span>{label}</span><small>{description}</small></span>
        : <span className="pd-nav-label">{label}</span>}
      {detail === undefined ? null : <span className="pd-nav-meta">{detail}</span>}
      {chevron ? <UiIcon name="chevronRight" size={16} className="pd-nav-chevron" /> : null}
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
