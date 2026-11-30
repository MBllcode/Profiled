import { useEffect, useState } from 'react';
import type { AppStatus, ControllerShortcutSettings, DisplayLayoutSnapshot, GamingProfileDisplayTopology } from '../../../bridge/contracts';
import type { ProfileSetupPageProps } from '../ProfileSetupPage';
import type { useSetupWorkflowState } from './useSetupWorkflowState';
import type { useDisplayConfigurationState } from '../../profiles/hooks/useDisplayConfigurationState';
import type { FinishOptions, useSettingsFormState } from '../../settings/hooks/useSettingsFormState';
import { isSameControllerShortcut } from '../../shortcuts/controllers';
import { steps, type FirstRunOptionalStep } from '../setupFlow';
import type { useProfileEditingFeature } from '../../profiles/hooks/useProfileEditingFeature';
import type { useSetupPageActions } from './useSetupPageActions';
import type { useDisplayProfileWorkflow } from '../../profiles/hooks/useDisplayProfileWorkflow';
import type { useSetupNavigation } from './useSetupNavigation';

type SetupState = ReturnType<typeof useSetupWorkflowState>;
type DisplayState = ReturnType<typeof useDisplayConfigurationState>;
type FormState = ReturnType<typeof useSettingsFormState>;
type ProfileFeature = ReturnType<typeof useProfileEditingFeature>;
type PageActions = ReturnType<typeof useSetupPageActions>;
type DisplayWorkflow = ReturnType<typeof useDisplayProfileWorkflow>;
type Navigation = ReturnType<typeof useSetupNavigation>;
type OptionalDraft =
  | { step: 'work-shortcuts'; hotkey: string; controller: ControllerShortcutSettings | null }
  | { step: 'app-behaviour'; finishOptions: FinishOptions };

type Options = {
  setupState: SetupState;
  displayState: DisplayState;
  formState: FormState;
  profileFeature: ProfileFeature;
  setupPageActions: PageActions;
  displayWorkflow: DisplayWorkflow;
  navigation: Navigation;
  saveAndReturnToDashboard: () => Promise<void>;
  flow: { activeSteps: ProfileSetupPageProps['activeSteps']; resolvedFlowPosition: number; currentStep: ProfileSetupPageProps['currentStep']; isNonFirstRunEditingSession: boolean; isLastStep: boolean; canGoBack: boolean };
  footerMessage: string;
  status: AppStatus;
  selectedProfileName: string;
  workModeLayout: DisplayLayoutSnapshot | null;
  onCaptureWorkLayout: (layout: DisplayLayoutSnapshot) => void;
  workModeSavedLayout: DisplayLayoutSnapshot | null;
  onWorkModeDraftChange: (topology: GamingProfileDisplayTopology) => void;
};

export function useSetupFeature(options: Options): ProfileSetupPageProps {
  const { setupState, displayState, formState, profileFeature, setupPageActions, displayWorkflow, navigation, flow } = options;
  const { mutations: profileMutations, controllerCapture } = profileFeature;
  const { setShowOverwriteProfileDialog, setPendingOverwriteProfileAction, setPendingNavigationAction, setShowUnsavedDialog } = setupState;
  const { launcher, language, setLanguage, gamingBehaviour, workBehaviour, hotkeys, finishOptions } = formState;
  const [optionalDraft, setOptionalDraft] = useState<OptionalDraft | null>(null);
  const workShortcut = displayState.workModeControllerShortcut;
  const hasOptionalChanges = optionalDraft?.step === 'work-shortcuts'
    ? hotkeys.workMode !== optionalDraft.hotkey
      || workShortcut?.holdDurationMs !== optionalDraft.controller?.holdDurationMs
      || (workShortcut !== optionalDraft.controller && !isSameControllerShortcut(workShortcut?.buttons, optionalDraft.controller?.buttons))
    : optionalDraft?.step === 'app-behaviour' && Object.keys(finishOptions).some(key => {
      const option = key as keyof FinishOptions;
      return finishOptions[option] !== optionalDraft.finishOptions[option];
    });

  function openFirstRunOption(step: FirstRunOptionalStep) {
    setOptionalDraft(step === 'work-shortcuts'
      ? { step, hotkey: hotkeys.workMode, controller: workShortcut }
      : { step, finishOptions });
    setupState.setError(null);
    setupState.setStepIndex(steps.findIndex(entry => entry.id === step));
  }

  function closeFirstRunOption(discard: boolean) {
    const draft = optionalDraft;
    if (discard && draft?.step === 'work-shortcuts') {
      formState.setHotkeys(current => ({ ...current, workMode: draft.hotkey }));
      displayState.setWorkModeControllerShortcut(draft.controller);
    }
    if (discard && draft?.step === 'app-behaviour') formState.setFinishOptions(draft.finishOptions);
    setOptionalDraft(null);
    displayState.setProfileHotkeyValidationError(null);
    displayState.setProfileControllerValidationError(null);
    setupState.setError(null);
    setupState.setStepIndex(steps.findIndex(entry => entry.id === 'summary'));
  }

  useEffect(() => {
    if (setupState.setupMode === 'None') {
      displayState.setProfileHotkeyValidationError(null);
      displayState.setProfileControllerValidationError(null);
    }
    if (setupState.setupMode === 'None' || (flow.currentStep.id !== 'controller' && flow.currentStep.id !== 'work-shortcuts')) {
      controllerCapture.resetTransientState();
      void controllerCapture.cancelActiveCapture();
    }
  }, [displayState.setProfileControllerValidationError, displayState.setProfileHotkeyValidationError, flow.currentStep.id, setupState.setupMode]);

  const page = {
    flow: {
      activeSteps: flow.activeSteps,
      resolvedFlowPosition: flow.resolvedFlowPosition,
      currentStep: flow.currentStep,
      isVeryFirstConfiguration: setupState.isVeryFirstConfiguration,
      isNonFirstRunEditingSession: flow.isNonFirstRunEditingSession,
      isEditingSection: setupState.isEditingSection,
      isCreatingProfileFlow: setupState.isCreatingProfileFlow,
      isSaving: setupState.isSaving,
      canGoBack: flow.canGoBack,
      isLastStep: flow.isLastStep,
      canSelectSidebarStep: !setupState.isVeryFirstConfiguration && !setupState.isSaving,
      footerMessage: options.footerMessage,
      hasError: Boolean(setupState.error || options.status.lastError),
      statusLastError: options.status.lastError,
      pendingOverwriteProfileAction: setupState.pendingOverwriteProfileAction,
      showOverwriteProfileDialog: setupState.showOverwriteProfileDialog,
      showUnsavedDialog: setupState.showUnsavedDialog
    },
    displays: {
      displays: displayState.displays,
      profiles: displayState.gamingProfiles,
      applicationDisplays: setupState.displayProfileDraft.profileName === options.selectedProfileName
        ? setupState.displayProfileDraft.topology.displays : [],
      updateProfileApplications: (applications: import('../../../bridge/contracts').ProfileApplication[]) => profileMutations.setProfileApplications(options.selectedProfileName, applications),
      selectedProfileName: options.selectedProfileName,
      displayValidationState: setupState.displayValidationState,
      displayDraftChange: setupState.handleDisplayDraftChange,
      setDisplayValidationState: setupState.handleDisplayValidationStateChange,
      isRefreshingDisplays: displayState.isRefreshingDisplays,
      isDisplaySettling: displayState.isDisplaySettling,
      displayListError: displayState.displayListError,
      refreshDisplays: displayWorkflow.refreshDisplays,
      workModeLayout: options.workModeLayout,
      onCaptureWorkLayout: options.onCaptureWorkLayout,
      workModeSavedLayout: options.workModeSavedLayout,
      onWorkModeDraftChange: options.onWorkModeDraftChange
    },
    profile: {
      launcher,
      language,
      setLanguage,
      gamingBehaviour,
      onChangeGamingBehaviour: profileMutations.updateGamingBehaviourFlag,
      workBehaviour,
      setWorkBehaviour: setupPageActions.setWorkBehaviour,
      hotkeys,
      profileHotkeyValidationError: displayState.profileHotkeyValidationError,
      profileControllerValidationError: displayState.profileControllerValidationError
    },
    controller: {
      workModeControllerShortcut: displayState.workModeControllerShortcut,
      profileControllerShortcut: displayState.gamingProfileControllerShortcuts[options.selectedProfileName] ?? null,
      controllerStatus: controllerCapture.status,
      captureSuccessButtons: controllerCapture.captureSuccessButtons,
      rejectedControllerButtons: controllerCapture.rejectedCaptureButtons,
      onHotkeyValidationErrorChange: displayState.setProfileHotkeyValidationError,
      onControllerValidationErrorChange: displayState.setProfileControllerValidationError,
      controllerNotice: controllerCapture.notice
    },
    actions: {
      firstRunOptions: { open: openFirstRunOption, close: closeFirstRunOption, hasChanges: hasOptionalChanges },
      startControllerCapture: setupPageActions.startControllerCapture,
      cancelControllerCapture: setupPageActions.cancelControllerCapture,
      removeWorkControllerShortcut: setupPageActions.removeWorkControllerShortcut,
      removeProfileControllerShortcut: setupPageActions.removeProfileControllerShortcut,
      removeWorkHotkey: setupPageActions.removeWorkHotkey,
      removeProfileHotkey: setupPageActions.removeProfileHotkey,
      changeWorkHotkey: profileMutations.updateWorkModeHotkey,
      changeProfileHotkey: setupPageActions.changeProfileHotkey,
      finishOptions,
      setFinishOptions: setupPageActions.setFinishOptions,
      requestNavigation: navigation.requestNavigation,
      saveAndReturnToDashboard: options.saveAndReturnToDashboard,
      handleOverwriteConfirm: navigation.handleOverwriteProfileDialogConfirm,
      handleUnsavedSave: navigation.handleUnsavedDialogSave,
      handleUnsavedDiscard: navigation.handleUnsavedDialogDiscard,
      setShowOverwriteProfileDialog,
      setPendingOverwriteProfileAction,
      setPendingNavigationAction,
      setShowUnsavedDialog,
      handleSidebarStepSelect: navigation.handleSidebarStepSelect,
      updateProfileLauncher: setupPageActions.updateProfileLauncher,
    }
  };
  return { ...page.flow, ...page.displays, ...page.profile, ...page.controller, ...page.actions };
}
