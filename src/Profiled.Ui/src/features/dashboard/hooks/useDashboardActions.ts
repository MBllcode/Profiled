import type { Profile } from '../../profiles/profileModel';
import { normalizeGamingProfileName } from '../../profiles/utils';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sendBridgeCommand } from '../../../bridge/webViewBridge';
import { type ModeCommand } from '../../profiles/profileCommands';
import type { AppStatus, DisplayLayoutSnapshot, ModeResult, ProfileDisplayIssue } from '../../../bridge/contracts';
import type { SettingsPayloadOverrides } from '../../settings/buildSettingsPayload';

type Options = {
  hasUnsavedChanges: boolean;
  isSetupComplete: boolean;
  selectedProfileName: string;
  profiles: Profile[];
  activeProfileName: string | null;
  saveCurrentSettings: (isFirstRunCompleted?: boolean, overrides?: SettingsPayloadOverrides) => Promise<unknown>;
  setStatus: (value: AppStatus | ((current: AppStatus) => AppStatus)) => void;
  setIsRemovingProfile: (value: boolean) => void;
  setActiveProfileName: (value: string | null) => void;
  setSelectedProfileName: (value: string) => void;
  setLayout: (value: DisplayLayoutSnapshot | null) => void;
  setError: (value: string | null) => void;
  setMessage: (value: string) => void;
  setTransientMessage: (value: string, durationMs?: number) => void;
};

export function useDashboardActions(options: Options) {
  const { t } = useTranslation();
  const [displayFailure, setDisplayFailure] = useState<{ profileName: string; issue: ProfileDisplayIssue; message: string } | null>(null);
  const { hasUnsavedChanges, isSetupComplete, selectedProfileName, profiles, activeProfileName, saveCurrentSettings, setStatus, setIsRemovingProfile, setActiveProfileName, setSelectedProfileName, setLayout, setError, setMessage, setTransientMessage } = options;

  async function runModeCommand(command: ModeCommand, saveBeforeRun = false, payload?: unknown) {
    setError(null);
    setDisplayFailure(null);
    const requestedName = command === 'activateProfile' && typeof payload === 'object' && payload !== null && 'profileName' in payload
      ? String(payload.profileName ?? '').trim() : '';
    try {
      if (saveBeforeRun || hasUnsavedChanges) await saveCurrentSettings(isSetupComplete);
      const modeResult = await sendBridgeCommand<ModeResult>(command, payload);
      if (!modeResult.success) {
        const message = modeResult.message || t('dashboard.runModeError');
        if (requestedName && modeResult.displayIssue) setDisplayFailure({ profileName: requestedName, issue: modeResult.displayIssue, message });
        setError(message);
        return;
      }
      if (command === 'enterWorkMode') {
        console.info('[GETSTATUS REQUEST FROM UI]', { timestamp: new Date().toISOString(), source: 'enterWorkMode completion' });
      }
      const nextStatus = await sendBridgeCommand<AppStatus>('getStatus');
      if (command === 'enterWorkMode') {
        console.info('[UI STATUS RECEIVED]', {
          timestamp: new Date().toISOString(),
          currentMode: nextStatus.currentMode,
          sessionState: nextStatus.sessionState,
          activeProfileName: nextStatus.activeProfileName,
          activeLauncher: nextStatus.activeLauncher,
          source: 'enterWorkMode completion'
        });
      }
      setStatus(nextStatus);
      if (command === 'enterWorkMode' && nextStatus.currentMode === 'Work' && nextStatus.sessionState === 'Idle') {
        setActiveProfileName(null);
      }
      if (requestedName) {
        const matched = profiles.find((profile) => profile.name.toLowerCase() === requestedName.toLowerCase());
        if (matched) {
          setActiveProfileName(matched.name); setSelectedProfileName(matched.name); setLayout(matched.layout);
          if (modeResult?.status !== 'NoChanges') {
            await saveCurrentSettings(isSetupComplete, { activeGamingProfileName: matched.name, gamingLayout: matched.layout });
          }
        }
      }
      if (modeResult.warning) {
        setTransientMessage(modeResult.warning, 6500);
      } else if (modeResult.status === 'NoChanges') {
        setTransientMessage(t('dashboard.profileAlreadyActive'));
      } else if (command === 'enterWorkMode') {
        setTransientMessage(t('dashboard.enterWorkModeCompleted'));
      } else {
        setTransientMessage(t('dashboard.profileActivated', { name: nextStatus.activeProfileName || selectedProfileName }));
      }
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : t('dashboard.runModeError'));
    }
  }

  async function deleteSelectedProfile() {
    const profileName = selectedProfileName.trim(); if (!profileName) return;
    const profileKey = profileName.toLowerCase(); const nextProfiles = profiles.filter((profile) => profile.name.toLowerCase() !== profileKey);
    if (nextProfiles.length === profiles.length) return;
    const deletedActiveProfile = activeProfileName?.toLowerCase() === profileKey;
    const nextActiveProfileName = deletedActiveProfile ? nextProfiles[0]?.name ?? null : activeProfileName && nextProfiles.some((profile) => profile.name === activeProfileName) ? activeProfileName : nextProfiles[0]?.name ?? null;
    const nextLayout = nextActiveProfileName ? nextProfiles.find((profile) => profile.name === nextActiveProfileName)?.layout ?? null : null;
    setDisplayFailure(null);
    setError(null); setIsRemovingProfile(true); setMessage(t('dashboard.deleteInProgress', { name: profileName }));
    try {
      await saveCurrentSettings(true, { gamingProfiles: nextProfiles, activeGamingProfileName: nextActiveProfileName, gamingLayout: nextLayout });
      setTransientMessage(t('dashboard.deleteSuccess', { name: profileName }));
    } catch (reason: unknown) { setError(reason instanceof Error ? reason.message : t('dashboard.deleteError')); }
    finally { setIsRemovingProfile(false); }
  }

  // Returns an error message for the dialog, or null after a successful save.
  async function updateProfileDetails(originalName: string, newName: string): Promise<string | null> {
    const name = normalizeGamingProfileName(newName);
    if (!name) return t('profile.nameRequired');
    const original = profiles.find((profile) => profile.name.toLowerCase() === originalName.toLowerCase());
    if (!original) return t('dashboard.runModeError');
    if (profiles.some((profile) => profile !== original && profile.name.toLowerCase() === name.toLowerCase())) return t('dashboard.editDialog.duplicateName');
    if (original.name === name) return null;
    const nextProfiles = profiles.map((profile) => profile === original ? { ...profile, name } : profile);
    const wasActive = activeProfileName?.toLowerCase() === original.name.toLowerCase();
    setError(null);
    try {
      await saveCurrentSettings(isSetupComplete, {
        gamingProfiles: nextProfiles,
        ...(wasActive ? { activeGamingProfileName: name } : {})
      });
      if (wasActive) setActiveProfileName(name);
      setSelectedProfileName(name);
      setTransientMessage(t('dashboard.editDialog.saved', { name }));
      return null;
    } catch (reason: unknown) {
      return reason instanceof Error ? reason.message : t('setup.saveFailed');
    }
  }

  function clearDisplayFailure() {
    if (!displayFailure) return;
    setDisplayFailure(null);
    setError(null);
  }

  return { runModeCommand, deleteSelectedProfile, updateProfileDetails, displayFailure, clearDisplayFailure };
}
