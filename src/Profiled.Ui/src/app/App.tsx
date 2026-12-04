import { useCallback, useEffect, useRef, useState } from 'react';
import { useProfileEditingFeature } from '../features/profiles/hooks/useProfileEditingFeature';
import { useDisplayProfileWorkflow } from '../features/profiles/hooks/useDisplayProfileWorkflow';
import { useDashboardFeature } from '../features/dashboard/hooks/useDashboardFeature';
import { profileSectionForStep, type ProfileSection } from '../features/dashboard/dashboardModel';
import { useSettingsIntegrationFeature } from '../features/settings/hooks/useSettingsIntegrationFeature';
import { useSetupWorkflowState } from '../features/setup/hooks/useSetupWorkflowState';
import { setI18nLanguage } from '../i18n/i18n';
import { useSetupNavigationFeature } from '../features/setup/hooks/useSetupNavigationFeature';
import { useSetupPageActions } from '../features/setup/hooks/useSetupPageActions';
import { useSetupFeature } from '../features/setup/hooks/useSetupFeature';
import { useDisplayConfigurationState } from '../features/profiles/hooks/useDisplayConfigurationState';
import { steps } from '../features/setup/setupFlow';
import { useSettingsFormState } from '../features/settings/hooks/useSettingsFormState';
import { useAppRuntimeState } from './hooks/useAppRuntimeState';
import { useSetupFlowController } from '../features/setup/hooks/useSetupFlowController';
import { AppView } from './AppView';
import { resolvePreferredProfileNameForPostSaveSelection } from '../features/profiles/utils';
import { normalizeGamingProfileName } from '../features/profiles/utils';
import { activeLayoutForSetup, areTopologiesEqual, getProfileTopology, normalizeCanvasTopology, topologyFromLegacy, topologyToLegacy } from '../features/displays/displayTopology';
import { createSettingsComparisonKey } from '../features/settings/settingsComparison';
import { resolveWorkingProfileName } from '../features/setup/setupRouting';
import { formatTransientOperation } from './status';
import { useTranslation } from 'react-i18next';
import { useUpdate } from './Updates';
import { sendBridgeCommand } from '../bridge/webViewBridge';
import { resolveTitleNotice } from './titleNotice';

const FOOTNOTE_ERROR_DURATION_MS = 6000;

export function App() {
  const { t } = useTranslation();
  const runtimeState = useAppRuntimeState();
  const { status, setStatus, settings, isRemovingProfile, setIsRemovingProfile } = runtimeState;
  const setupState = useSetupWorkflowState();
  const {
    stepIndex, setStepIndex, message, setMessage,
    setTransientMessage, error, setError, isSaving,
    setIsSaving, isInitialLoading, setupMode, setSetupMode,
    isHydrated, bootstrapRoute, setBootstrapRoute, editingProfileId,
    setEditingProfileId, isSetupComplete, setIsSetupComplete, hasAdvancedInCreateProfileFlow,
    setHasAdvancedInCreateProfileFlow, hasUnsavedChanges, setHasUnsavedChanges, pendingNavigationAction,
    setPendingNavigationAction, setShowUnsavedDialog, setShowOverwriteProfileDialog, pendingOverwriteProfileAction,
    setPendingOverwriteProfileAction, displayProfileDraft, setDisplayValidationState, displayProfileDraftRef,
    pendingSettingsOverrideRef, syncDisplayProfileDraft, markUnsavedChanges
  } = setupState;
  const isVeryFirstConfiguration = setupMode === 'FirstRun';
  const isEditingSection = setupMode === 'EditProfile' || setupMode === 'EditGlobal';
  const isCreatingProfileFlow = setupMode === 'CreateProfile';
  const [selectedGamingBehaviourProfileName, setSelectedGamingBehaviourProfileName] = useState('');
  const persistedSettingsBaselineRef = useRef<string | null>(null);
  const workingProfileName = resolveWorkingProfileName(setupMode, displayProfileDraft.profileName, selectedGamingBehaviourProfileName);
  const displayState = useDisplayConfigurationState({ selectedProfileName: selectedGamingBehaviourProfileName });
  const {
    displays, setDisplays, setIsRefreshingDisplays, setDisplayListError,
    selectedConsoleDisplay, setSelectedConsoleDisplay, selectedConsoleDisplays, setSelectedConsoleDisplays,
    setGamingLayout, workModeLayout, setWorkModeLayout,
    gamingProfiles, setGamingProfiles, activeGamingProfileName, setActiveGamingProfileName,
    gamingProfileBehaviours, gamingProfileLaunchers, gamingProfileHotkeys, gamingProfileControllerShortcuts,
    workModeControllerShortcut, setWorkModeControllerShortcut, profileHotkeyValidationError, setProfileHotkeyValidationError,
    profileControllerValidationError, setProfileControllerValidationError
  } = displayState;
  const formState = useSettingsFormState();
  const { hotkeys, setHotkeys, launcher, setLauncher, language, gamingBehaviour, setGamingBehaviour, workBehaviour, setWorkBehaviour, setFinishOptions } = formState;

  useEffect(() => {
    setI18nLanguage(language);
  }, [language]);

  const profileFeature = useProfileEditingFeature({
    setProfiles: setGamingProfiles,
    workingProfileName,
    gamingBehaviour,
    profileBehaviours: gamingProfileBehaviours,
    profileHotkeys: gamingProfileHotkeys,
    profileControllerShortcuts: gamingProfileControllerShortcuts,
    workModeControllerShortcut,
    workModeHotkey: hotkeys.workMode,
    setGamingBehaviour,
    setLauncher,
    setWorkModeControllerShortcut,
    setHotkeys,
    setProfileHotkeyValidationError,
    setProfileControllerValidationError,
    setError,
    markUnsavedChanges
  });
  const { mutations: profileMutations, controllerCapture } = profileFeature;

  const setupPageActions = useSetupPageActions({
    workingProfileName,
    setLauncher,
    setWorkBehaviour,
    setFinishOptions,
    markUnsavedChanges,
    setProfileLauncher: profileMutations.setProfileLauncher,
    updateProfileHotkey: profileMutations.updateProfileHotkey,
    updateProfileControllerShortcut: profileMutations.updateProfileControllerShortcut,
    updateWorkModeHotkey: profileMutations.updateWorkModeHotkey,
    updateWorkModeControllerShortcut: profileMutations.updateWorkModeControllerShortcut,
    startControllerCapture: controllerCapture.startCapture,
    cancelControllerCapture: controllerCapture.cancelCapture
  });

  const displayWorkflow = useDisplayProfileWorkflow({
    displayProfileDraftRef,
    displays,
    profiles: gamingProfiles,
    selectedProfileName: editingProfileId ?? workingProfileName,
    isCreatingProfileFlow,
    isEditingSection,
    gamingBehaviour,
    launcher,
    setDisplays,
    setIsRefreshingDisplays,
    setDisplayListError,
    setDisplayValidationState,
    setProfiles: setGamingProfiles,
    setActiveProfileName: setActiveGamingProfileName,
    setLayout: setGamingLayout,
    setSelectedProfileName: setSelectedGamingBehaviourProfileName,
    pendingSettingsOverrideRef,
    setPendingOverwriteProfileAction,
    setShowOverwriteProfileDialog,
    markUnsavedChanges,
    setError,
    setMessage,
    setTransientMessage
  });

  const flow = useSetupFlowController({
    stepIndex,
    setupMode,
    activeGamingProfileName,
    selectedProfileName: workingProfileName,
    profiles: gamingProfiles,
    profileBehaviours: gamingProfileBehaviours,
    profileLaunchers: gamingProfileLaunchers,
    profileHotkeys: gamingProfileHotkeys,
    gamingBehaviour,
    launcher,
    setSelectedConsoleDisplays,
    setSelectedConsoleDisplay,
    setSelectedProfileName: setSelectedGamingBehaviourProfileName,
    setGamingBehaviour,
    setLauncher,
    setHotkeys,
    displays,
    selectedConsoleDisplays,
    selectedConsoleDisplay,
    controllerCapture
  });
  const { activeStepIndexes, currentStep, resolvedFlowPosition, isLastStep } = flow;
  // The dashboard opens the profile section last open while editing a profile (or last chosen on the dashboard), so
  // saving or returning shows what was just viewed or changed. A new profile always opens on its displays.
  const [dashboardProfileSection, setDashboardProfileSection] = useState<ProfileSection>('displays');
  useEffect(() => {
    if (setupMode === 'CreateProfile' || setupMode === 'FirstRun') {
      setDashboardProfileSection('displays');
      return;
    }
    if (setupMode !== 'EditProfile') return;
    const section = profileSectionForStep(currentStep.id);
    if (section) setDashboardProfileSection(section);
  }, [setupMode, currentStep.id]);
  const isModeSwitching = status.isBusy || Boolean(status.transientOperation?.isActive);
  const { setAllowInstall } = useUpdate();
  const signaledReady = useRef(false);
  useEffect(() => {
    const hydrated = isHydrated && !isInitialLoading && bootstrapRoute !== 'Loading' && settings !== null;
    setAllowInstall(hydrated && bootstrapRoute === 'Dashboard' && setupMode === 'None' &&
      !hasUnsavedChanges && !isSaving && !isRemovingProfile && !isModeSwitching &&
      status.state === 'WorkMode' && status.sessionState === 'Idle' && !status.activeProfileName);
    if (hydrated && !signaledReady.current) {
      signaledReady.current = true;
      void sendBridgeCommand('updateUiReady').catch(() => {});
    }
    return () => setAllowInstall(false);
  }, [isHydrated, isInitialLoading, bootstrapRoute, settings, setupMode, hasUnsavedChanges, isSaving,
    isRemovingProfile, isModeSwitching, status.state, status.sessionState, status.activeProfileName, setAllowInstall]);

  useEffect(() => {
    if (!error && !status.lastError) return;

    const timer = window.setTimeout(() => {
      setError(null);
      setStatus((current) => current.lastError === status.lastError && status.lastError !== null
        ? { ...current, lastError: null }
        : current);
    }, FOOTNOTE_ERROR_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [error, setError, setStatus, status.lastError]);

  // Completion notices expire only when the dashboard is idle. New work cancels the timer.
  useEffect(() => {
    if (!message || bootstrapRoute !== 'Dashboard' || setupMode !== 'None'
      || isSaving || isRemovingProfile || isModeSwitching || error || status.lastError) return;
    const timer = window.setTimeout(() => setMessage(''), 4000);
    return () => window.clearTimeout(timer);
  }, [message, bootstrapRoute, setupMode, isSaving, isRemovingProfile, isModeSwitching, error, status.lastError, setMessage]);

  const transientMessage = formatTransientOperation(status.transientOperation, t);
  const canSelectSidebarStep = !isVeryFirstConfiguration && !isSaving;
  const handleWorkModeDraftChange = useCallback((topology: Parameters<typeof topologyToLegacy>[0]) => {
    setWorkModeLayout(topologyToLegacy(topology, displays));
  }, [displays, setWorkModeLayout]);

  const settingsIntegration = useSettingsIntegrationFeature({
    form: formState, display: displayState, setup: setupState, runtime: runtimeState,
    preferredProfileName: () => resolvePreferredProfileNameForPostSaveSelection(displayProfileDraftRef.current.profileName, selectedGamingBehaviourProfileName),
    setSelectedProfileName: setSelectedGamingBehaviourProfileName,
    applyControllerStatus: controllerCapture.applyStatus
  });
  const { applySettingsToState, buildSettingsPayload, saveCurrentSettings, persistAndReturnToDashboard } = settingsIntegration;

  useEffect(() => {
    if (!isHydrated || !settings) return;

    const draftHasContent = Boolean(displayProfileDraft.profileName.trim()) || displayProfileDraft.topology.displays.length > 0;
    let hasDisplayDraftChanges = false;
    if (draftHasContent && setupMode === 'CreateProfile') {
      hasDisplayDraftChanges = true;
    } else if (draftHasContent && setupMode === 'EditProfile') {
      const editedProfileName = editingProfileId || selectedGamingBehaviourProfileName;
      const editedProfile = gamingProfiles.find((profile) => normalizeGamingProfileName(profile.name) === normalizeGamingProfileName(editedProfileName));
      hasDisplayDraftChanges = !editedProfile
        || normalizeGamingProfileName(displayProfileDraft.profileName) !== normalizeGamingProfileName(editedProfile.name)
        || !areTopologiesEqual(displayProfileDraft.topology, getProfileTopology(editedProfile));
    }

    const savedWorkModeTopology = settings.workMode.defaultDisplayLayout
      ? normalizeCanvasTopology(topologyFromLegacy(settings.workMode.defaultDisplayLayout))
      : { displays: [] };
    const draftWorkModeTopology = workModeLayout
      ? normalizeCanvasTopology(topologyFromLegacy(workModeLayout))
      : { displays: [] };
    const hasWorkModeLayoutChanges = !areTopologiesEqual(draftWorkModeTopology, savedWorkModeTopology);

    const candidate = buildSettingsPayload(settings.ui?.isFirstRunCompleted ?? false, pendingSettingsOverrideRef.current ?? undefined);
    const candidateForPersistedComparison = {
      ...candidate,
      workMode: {
        ...candidate.workMode,
        defaultDisplayLayout: settings.workMode.defaultDisplayLayout ?? null
      }
    };
    const candidateKey = createSettingsComparisonKey(candidateForPersistedComparison);

    // The bridge payload can contain legacy/default fields that are normalized by
    // buildSettingsPayload. Establish the baseline from that canonical payload
    // after hydration instead of comparing two differently-shaped objects.
    if (setupMode === 'None') {
      persistedSettingsBaselineRef.current = candidateKey;
      if (hasUnsavedChanges) setHasUnsavedChanges(false);
      return;
    }

    if (persistedSettingsBaselineRef.current === null) {
      persistedSettingsBaselineRef.current = candidateKey;
      return;
    }

    const hasPersistedStateChanges = persistedSettingsBaselineRef.current !== candidateKey;
    const nextDirtyState = hasDisplayDraftChanges || hasWorkModeLayoutChanges || hasPersistedStateChanges;
    if (hasUnsavedChanges !== nextDirtyState) setHasUnsavedChanges(nextDirtyState);
  }, [
    buildSettingsPayload,
    displayProfileDraft,
    editingProfileId,
    gamingProfiles,
    hasUnsavedChanges,
    isHydrated,
    selectedGamingBehaviourProfileName,
    setHasUnsavedChanges,
    settings,
    setupMode,
    workModeLayout
  ]);

  const dashboardPage = useDashboardFeature({
    status,
    workModeLayout: settings?.workMode.defaultDisplayLayout ?? null,
    enabledRestoreOptionCount: Object.values(workBehaviour).filter(Boolean).length,
    gamingProfiles,
    activeGamingProfileName,
    selectedProfileName: selectedGamingBehaviourProfileName,
    globalWorkModeHotkey: hotkeys.workMode,
    isModeSwitching,
    isRemovingProfile,
    hasUnsavedChanges,
    setHasUnsavedChanges,
    isSetupComplete,
    saveCurrentSettings,
    setStatus,
    setIsRemovingProfile,
    setActiveProfileName: setActiveGamingProfileName,
    setSelectedProfileName: setSelectedGamingBehaviourProfileName,
    setLayout: setGamingLayout,
    setError,
    setMessage,
    setTransientMessage,
    syncDisplayProfileDraft,
    setStepIndex,
    setSetupMode,
    setHasAdvancedInCreateProfileFlow,
    setIsSetupComplete,
    setProfileHotkeyValidationError,
    setProfileControllerValidationError,
    setHotkeys,
    setGamingBehaviour,
    setLauncher,
    setShowOverwriteProfileDialog,
    setBootstrapRoute,
    setEditingProfileId
  });

  const setupNavigationFeature = useSetupNavigationFeature({
    hasDefaultLayout: workModeLayout !== null && activeLayoutForSetup(workModeLayout) !== null,
    setupMode,
    hasAdvancedInCreateProfileFlow,
    hasUnsavedChanges,
    hasShortcutValidationError: Boolean(profileHotkeyValidationError || profileControllerValidationError),
    isLastStep,
    canSelectSidebarStep,
    currentStepId: currentStep.id,
    stepIndex,
    activeStepIndexes,
    resolvedFlowPosition,
    isSetupComplete,
    pendingNavigationAction,
    pendingOverwriteProfileAction,
    settings,
    pendingSettingsOverrideRef,
    saveCurrentSettings,
    persistAndReturnToDashboard,
    commitGamingDisplayDraft: displayWorkflow.commitGamingDisplayDraft,
    resolveStepIndex: (stepId) => steps.findIndex((step) => step.id === stepId),
    applySettingsToState,
    resetDisplayProfileDraft: () => syncDisplayProfileDraft({ profileName: '', topology: { displays: [] } }),
    setPendingNavigationAction,
    setPendingOverwriteProfileAction,
    setShowOverwriteProfileDialog,
    setShowUnsavedDialog,
    setError,
    setMessage,
    setStepIndex,
    setHasAdvancedInCreateProfileFlow,
    setSetupMode,
    setBootstrapRoute,
    setEditingProfileId,
    setIsSetupComplete,
    setIsSaving,
    setHasUnsavedChanges
  });
  const { saveAndReturnToDashboard, navigation } = setupNavigationFeature;

  const setupPage = useSetupFeature({
    setupState,
    displayState,
    formState,
    profileFeature,
    setupPageActions,
    displayWorkflow,
    navigation,
    saveAndReturnToDashboard,
    flow,
    status,
    selectedProfileName: workingProfileName,
    workModeLayout,
    workModeSavedLayout: settings?.workMode?.defaultDisplayLayout ?? null,
    onCaptureWorkLayout: setWorkModeLayout,
    onWorkModeDraftChange: handleWorkModeDraftChange
  });

  // Status notices live in the middle of the native title bar, not in the page footers. A display failure on the
  // dashboard is already shown beside its "Edit displays" action, so it is not repeated there.
  const dashboardFailureMessage = bootstrapRoute === 'Dashboard' && setupMode === 'None' ? dashboardPage.displayFailure?.message ?? null : null;
  const titleNotice = resolveTitleNotice({
    transient: transientMessage,
    error: error || status.lastError,
    message,
    quietMessages: [t('setup.ready'), t('setup.sectionSelected'), t('dashboard.editSection')],
    shownElsewhere: dashboardFailureMessage
  });
  const titleNoticeText = titleNotice?.text ?? '';
  const titleNoticeTone = titleNotice?.tone ?? 'info';
  useEffect(() => {
    void sendBridgeCommand('setTitleNotice', { text: titleNoticeText, tone: titleNoticeTone }).catch(() => {});
  }, [titleNoticeText, titleNoticeTone]);

  return <>
    {/* The title bar is outside the page, so screen readers hear the same notice from this live region. */}
    <p className="pd-visually-hidden" role={titleNoticeTone === 'error' ? 'alert' : 'status'}>{titleNoticeText}</p>
    <AppView
    isInitialLoading={isInitialLoading}
    isHydrated={isHydrated}
    bootstrapRoute={bootstrapRoute}
    dashboard={{ ...dashboardPage, profileSection: dashboardProfileSection, onProfileSectionChange: setDashboardProfileSection }}
    setup={setupPage}
  />
  </>;
}
