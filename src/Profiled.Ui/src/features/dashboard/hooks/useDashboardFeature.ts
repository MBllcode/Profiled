import type { Profile } from '../../profiles/profileModel';
import type { Dispatch, SetStateAction } from 'react';
import type { AppStatus, DisplayLayoutSnapshot } from '../../../bridge/contracts';
import type { SettingsPayloadOverrides } from '../../settings/buildSettingsPayload';
import { steps, type SettingsStepId, type SetupMode } from '../../setup/setupFlow';
import { useDashboardActions } from './useDashboardActions';
import { useDashboardSetupActions } from './useDashboardSetupActions';
import type { BootstrapRoute } from '../../setup/setupRouting';
import type { GamingBehaviourState } from '../../settings/hooks/useSettingsFormState';

type Options = {
  status: AppStatus;
  workModeLayout: DisplayLayoutSnapshot | null;
  enabledRestoreOptionCount: number;
  gamingProfiles: Profile[];
  activeGamingProfileName: string | null;
  selectedProfileName: string;
  globalWorkModeHotkey: string;
  isModeSwitching: boolean;
  isRemovingProfile: boolean;
  message: string;
  hasError: boolean;
  hasUnsavedChanges: boolean;
  isSetupComplete: boolean;
  saveCurrentSettings: (isFirstRunCompleted?: boolean, overrides?: SettingsPayloadOverrides) => Promise<unknown>;
  setStatus: Dispatch<SetStateAction<AppStatus>>;
  setIsRemovingProfile: (value: boolean) => void;
  setActiveProfileName: (value: string | null) => void;
  setSelectedProfileName: (value: string) => void;
  setLayout: (value: DisplayLayoutSnapshot | null) => void;
  setError: (value: string | null) => void;
  setMessage: Dispatch<SetStateAction<string>>;
  setTransientMessage: (value: string, durationMs?: number) => void;
  syncDisplayProfileDraft: (draft: { profileName: string; topology: import('../../../bridge/contracts').GamingProfileDisplayTopology }) => void;
  setStepIndex: Dispatch<SetStateAction<number>>;
  setSetupMode: Dispatch<SetStateAction<SetupMode>>;
  setBootstrapRoute: Dispatch<SetStateAction<BootstrapRoute>>;
  setEditingProfileId: Dispatch<SetStateAction<string | null>>;
  setHasAdvancedInCreateProfileFlow: Dispatch<SetStateAction<boolean>>;
  setHasUnsavedChanges: Dispatch<SetStateAction<boolean>>;
  setIsSetupComplete: Dispatch<SetStateAction<boolean>>;
  setProfileHotkeyValidationError: Dispatch<SetStateAction<string | null>>;
  setProfileControllerValidationError: Dispatch<SetStateAction<string | null>>;
  setHotkeys: Dispatch<SetStateAction<{ consoleMode: string; gamingMode: string; workMode: string }>>;
  setLauncher: (launcher: 'None') => void;
  setGamingBehaviour: Dispatch<SetStateAction<GamingBehaviourState>>;
  setShowOverwriteProfileDialog: Dispatch<SetStateAction<boolean>>;
};

export function useDashboardFeature(options: Options) {
  const dashboardActions = useDashboardActions({
    hasUnsavedChanges: options.hasUnsavedChanges,
    isSetupComplete: options.isSetupComplete,
    selectedProfileName: options.selectedProfileName,
    profiles: options.gamingProfiles,
    activeProfileName: options.activeGamingProfileName,
    saveCurrentSettings: options.saveCurrentSettings,
    setStatus: options.setStatus,
    setIsRemovingProfile: options.setIsRemovingProfile,
    setActiveProfileName: options.setActiveProfileName,
    setSelectedProfileName: options.setSelectedProfileName,
    setLayout: options.setLayout,
    setError: options.setError,
    setMessage: options.setMessage,
    setTransientMessage: options.setTransientMessage
  });
  const setupActions = useDashboardSetupActions({
    steps,
    profiles: options.gamingProfiles,
    selectedProfileName: options.selectedProfileName,
    setStepIndex: options.setStepIndex,
    setSetupMode: options.setSetupMode,
    setBootstrapRoute: options.setBootstrapRoute,
    setEditingProfileId: options.setEditingProfileId,
    setHasAdvancedInCreateProfileFlow: options.setHasAdvancedInCreateProfileFlow,
    setHasUnsavedChanges: options.setHasUnsavedChanges,
    setIsSetupComplete: options.setIsSetupComplete,
    syncDisplayProfileDraft: options.syncDisplayProfileDraft,
    setProfileHotkeyValidationError: options.setProfileHotkeyValidationError,
    setProfileControllerValidationError: options.setProfileControllerValidationError,
    setHotkeys: options.setHotkeys,
    setGamingBehaviour: options.setGamingBehaviour,
    setLauncher: options.setLauncher,
    setShowOverwriteProfileDialog: options.setShowOverwriteProfileDialog,
    setMessage: options.setMessage
  });

  return {
      status: options.status,
      workModeLayout: options.workModeLayout,
      enabledRestoreOptionCount: options.enabledRestoreOptionCount,
      gamingProfiles: options.gamingProfiles,
      activeProfileName: options.activeGamingProfileName,
      selectedProfileName: options.selectedProfileName,
      globalWorkModeHotkey: options.globalWorkModeHotkey,
      isModeSwitching: options.isModeSwitching,
      isRemovingProfile: options.isRemovingProfile,
      message: options.message,
      hasError: options.hasError,
      displayFailure: dashboardActions.displayFailure,
      runModeCommand: dashboardActions.runModeCommand,
      deleteSelectedProfile: dashboardActions.deleteSelectedProfile,
      selectProfile: (profileName: string) => {
        if (profileName !== options.selectedProfileName) dashboardActions.clearDisplayFailure();
        options.setSelectedProfileName(profileName);
      },
      createProfile: setupActions.createProfile,
      editSettings: (stepId: SettingsStepId, profileName?: string) => {
        dashboardActions.clearDisplayFailure();
        setupActions.editSettings(stepId, profileName);
      }
  };
}
