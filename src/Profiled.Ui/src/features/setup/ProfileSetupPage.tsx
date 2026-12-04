import { activeLayoutForSetup, topologyFromLegacy } from '../displays/displayTopology';
import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { AppBehaviourStep } from '../settings/components/AppBehaviourStep';
import { ProfileBehaviourStep } from '../profiles/components/ProfileBehaviourStep';
import { ControllerStep } from '../shortcuts/components/ControllerStep';
import { DisplaysStep } from '../displays/components/DisplaysStep';
import { LauncherStep } from '../profiles/components/LauncherStep';
import { FirstRunLayoutStep } from './components/FirstRunLayoutStep';
import { FirstRunSummaryStep } from './components/FirstRunSummaryStep';
import { WelcomeStep } from './components/WelcomeStep';
import { WorkBehaviourStep } from '../settings/components/WorkBehaviourStep';
import { UiIcon, type UiIconName } from '../../shared/ui/UiPrimitives';
import { AppIcon, type AppIconName } from '../../shared/ui/AppIcon';
import { ViewportContent } from '../../shared/ui/ViewportContent';
import { MotionDialog } from '../../shared/ui/MotionDialog';
import { motionTiming, reducedMotionQuery } from '../../shared/ui/motion';
import type { AppSettings, ControllerShortcutSettings, ControllerStatusInfo, DisplayDeviceInfo, DisplayLayoutSnapshot, GamingProfileDisplayTopology } from '../../bridge/contracts';
import type { Profile } from '../profiles/profileModel';
import landscape from '../../assets/sidebar-landscape.svg';
import type { ProfileApplication, ProfileDisplayTarget } from '../../bridge/contracts';
import type { LauncherType } from '../profiles/profileCommands';

import { isFirstRunOptionalStep, type FirstRunOptionalStep, type SetupStep, type StepId } from './setupFlow';

// Editor sections carry their Retro category icon; steps without a category keep a simple line icon.
const sectionIcons: Record<StepId, AppIconName | UiIconName> = {
  welcome: 'globe',
  'gaming-display': 'displays',
  'work-display': 'displays',
  launcher: 'applications',
  'profile-behaviour': 'desktop-changes',
  'work-behaviour': 'restore',
  'work-shortcuts': 'shortcuts',
  controller: 'shortcuts',
  'app-behaviour': 'settings',
  summary: 'check'
};
const categoryIcons: ReadonlySet<string> = new Set<AppIconName>(['displays', 'applications', 'desktop-changes', 'restore', 'shortcuts', 'settings']);

type PendingNavigationAction = 'goBack' | 'goNext' | 'returnToDashboard';
type OverwriteProfileAction = 'next' | 'save' | 'save-then-continue';
type GamingBehaviourState = Pick<AppSettings['gaming'], 'hideDesktopIcons' | 'hideTaskbar' | 'closeVisibleWindows' | 'minimizeRemainingWindows' | 'moveCursorToCorner' | 'hideCursor' | 'startLauncher' | 'bringLauncherToForeground'>;
type WorkBehaviourState = Pick<AppSettings['workMode'], 'closeLauncher' | 'showTaskbars' | 'showDesktopIcons' | 'doNotMinimizeWindows'>;
type HotkeysState = { consoleMode: string; gamingMode: string; workMode: string };
type FinishOptions = { startWithWindows: boolean; startMinimized: boolean; startMenuShortcut: boolean; desktopShortcut: boolean; startupBehavior: 'AlwaysWorkMode' | 'RestoreLastActiveMode' | 'AlwaysProfile'; startupProfileId: string | null };
type DisplayValidationState = { showNameError: boolean; showSelectionError: boolean };

export type ProfileSetupPageProps = {
  activeSteps: SetupStep[];
  resolvedFlowPosition: number;
  currentStep: { id: StepId };

  isVeryFirstConfiguration: boolean;
  isNonFirstRunEditingSession: boolean;
  isEditingSection: boolean;
  isCreatingProfileFlow: boolean;
  isSaving: boolean;
  canGoBack: boolean;
  isLastStep: boolean;
  canSelectSidebarStep: boolean;
  pendingOverwriteProfileAction: OverwriteProfileAction | null;
  showOverwriteProfileDialog: boolean;
  showUnsavedDialog: boolean;
  displays: DisplayDeviceInfo[];
  profiles: Profile[];
  applicationDisplays: ProfileDisplayTarget[];
  updateProfileApplications: (applications: ProfileApplication[]) => void;
  selectedProfileName: string;
  displayValidationState: DisplayValidationState;
  displayDraftChange: (profileName: string, topology: GamingProfileDisplayTopology) => void;
  setDisplayValidationState: (state: DisplayValidationState) => void;
  isRefreshingDisplays: boolean;
  isDisplaySettling: boolean;
  displayListError: string | null;
  refreshDisplays: () => Promise<void>;
  workModeLayout: DisplayLayoutSnapshot | null;
  onCaptureWorkLayout: (layout: DisplayLayoutSnapshot) => void;
  workModeSavedLayout: DisplayLayoutSnapshot | null;
  onWorkModeDraftChange: (topology: GamingProfileDisplayTopology) => void;
  launcher: LauncherType;
  language: import('../../i18n/language').SupportedLanguage;
  setLanguage: (value: import('../../i18n/language').SupportedLanguage) => void;
  gamingBehaviour: GamingBehaviourState;
  onChangeGamingBehaviour: (key: keyof GamingBehaviourState, value: boolean) => void;
  workBehaviour: WorkBehaviourState;
  setWorkBehaviour: (behaviour: WorkBehaviourState) => void;
  hotkeys: HotkeysState;
  profileHotkeyValidationError: string | null;
  profileControllerValidationError: string | null;
  onHotkeyValidationErrorChange: (value: string | null) => void;
  workModeControllerShortcut: ControllerShortcutSettings | null;
  profileControllerShortcut: ControllerShortcutSettings | null;
  controllerStatus: ControllerStatusInfo;
  captureSuccessButtons: string[] | null;
  rejectedControllerButtons: string[] | null;
  onControllerValidationErrorChange: (value: string | null) => void;
  controllerNotice: 'missing' | 'disconnected' | null;
  startControllerCapture: (profileId: string) => void;
  cancelControllerCapture: () => void;
  removeWorkControllerShortcut: () => void;
  removeProfileControllerShortcut: () => void;
  removeWorkHotkey: () => void;
  removeProfileHotkey: () => void;
  changeWorkHotkey: (value: string) => boolean;
  changeProfileHotkey: (value: string) => boolean;
  finishOptions: FinishOptions;
  setFinishOptions: (options: FinishOptions) => void;
  firstRunOptions: { open: (step: FirstRunOptionalStep) => void; close: (discard: boolean) => void; hasChanges: boolean };
  requestNavigation: (action: PendingNavigationAction) => void;
  saveAndReturnToDashboard: () => Promise<void>;
  handleOverwriteConfirm: () => Promise<void>;
  handleUnsavedSave: () => Promise<void>;
  handleUnsavedDiscard: () => Promise<void>;
  setShowOverwriteProfileDialog: (show: boolean) => void;
  setPendingOverwriteProfileAction: (action: OverwriteProfileAction | null) => void;
  setPendingNavigationAction: (action: PendingNavigationAction | null) => void;
  setShowUnsavedDialog: (show: boolean) => void;
  handleSidebarStepSelect: (stepId: StepId) => Promise<void>;
  updateProfileLauncher: (launcher: LauncherType) => void;
};

export function ProfileSetupPage({
  activeSteps, resolvedFlowPosition, currentStep, isVeryFirstConfiguration, isNonFirstRunEditingSession, isEditingSection, isCreatingProfileFlow, isSaving, canGoBack, isLastStep, canSelectSidebarStep, pendingOverwriteProfileAction, showOverwriteProfileDialog, showUnsavedDialog, displays, profiles, applicationDisplays, updateProfileApplications, selectedProfileName, displayValidationState, displayDraftChange, setDisplayValidationState, isRefreshingDisplays, isDisplaySettling, displayListError, refreshDisplays, launcher, language, setLanguage, gamingBehaviour, onChangeGamingBehaviour, workBehaviour, setWorkBehaviour, hotkeys, profileHotkeyValidationError, profileControllerValidationError, onHotkeyValidationErrorChange, workModeControllerShortcut, profileControllerShortcut, controllerStatus, captureSuccessButtons, rejectedControllerButtons, onControllerValidationErrorChange, controllerNotice, startControllerCapture, cancelControllerCapture, removeWorkControllerShortcut, removeProfileControllerShortcut, removeWorkHotkey, removeProfileHotkey, changeWorkHotkey, changeProfileHotkey, finishOptions, setFinishOptions, firstRunOptions, workModeLayout, onCaptureWorkLayout, workModeSavedLayout, onWorkModeDraftChange, requestNavigation, saveAndReturnToDashboard, handleOverwriteConfirm, handleUnsavedSave, handleUnsavedDiscard, setShowOverwriteProfileDialog, setPendingOverwriteProfileAction, setPendingNavigationAction, setShowUnsavedDialog, handleSidebarStepSelect, updateProfileLauncher}: ProfileSetupPageProps) {
  const { t } = useTranslation();
  const pageRef = useRef<HTMLElement>(null);
  const previousPosition = useRef(resolvedFlowPosition);
  useLayoutEffect(() => {
    const page = pageRef.current;
    const offset = resolvedFlowPosition < previousPosition.current ? -15 : 15;
    previousPosition.current = resolvedFlowPosition;
    const preference = window.matchMedia(reducedMotionQuery);
    if (!page || preference.matches) return;
    const animation = page.animate({ opacity: [.42, 1], transform: [`translateX(${offset}px)`, 'none'] }, motionTiming(getComputedStyle(page), '--motion-navigation'));
    const stop = () => animation.cancel();
    preference.addEventListener('change', stop);
    return () => {
      preference.removeEventListener('change', stop);
      stop();
    };
  }, [currentStep.id, resolvedFlowPosition]);
  const [editingReturnLayout, setEditingReturnLayout] = useState(false);
  const [detectedLayout, setDetectedLayout] = useState<DisplayLayoutSnapshot | null>(null);
  const [showOptionalDialog, setShowOptionalDialog] = useState(false);
  const optionalEditor = isVeryFirstConfiguration && isFirstRunOptionalStep(currentStep.id);
  const optionalEditorToRestore = useRef<FirstRunOptionalStep | null>(null);
  const firstRunContent = useRef<HTMLDivElement>(null);
  const optionalDialogCancel = useRef<HTMLButtonElement>(null);
  const optionalBackButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const content = firstRunContent.current;
    if (currentStep.id === 'summary' && optionalEditorToRestore.current) {
      content?.querySelector<HTMLButtonElement>(`[data-first-run-option="${optionalEditorToRestore.current}"]`)?.focus();
      optionalEditorToRestore.current = null;
    } else if (optionalEditor || currentStep.id === 'summary') {
      content?.focus();
    }
  }, [currentStep.id, optionalEditor]);

  useLayoutEffect(() => {
    if (showOptionalDialog) optionalDialogCancel.current?.focus();
  }, [showOptionalDialog]);

  function closeOptionalDialog() {
    setShowOptionalDialog(false);
    // The footer becomes focusable again once the modal closes.
    requestAnimationFrame(() => optionalBackButton.current?.focus());
  }

  function returnFromOptionalEditor(discard: boolean) {
    setShowOptionalDialog(false);
    firstRunOptions.close(discard);
  }

  const captureReturnLayout = useCallback((layout: DisplayLayoutSnapshot) => {
    setDetectedLayout(layout);
    onCaptureWorkLayout(layout);
  }, [onCaptureWorkLayout]);
  const sidebarSteps = activeSteps.map((step) => ({
    id: step.id,
    title: t(step.titleKey)
  }));
  const hasShortcutValidationError = Boolean(profileHotkeyValidationError || profileControllerValidationError);

  const stepNumber = resolvedFlowPosition + 1;
  const renderStep = (): ReactNode => {
    if (currentStep.id === 'welcome') return <WelcomeStep language={language} setLanguage={setLanguage} />;
    if (currentStep.id === 'summary') return <FirstRunSummaryStep language={language}
      displayCount={workModeLayout?.displays.filter(display => display.isActive).length ?? 0} disabled={isSaving}
      onOpen={(step) => {
        optionalEditorToRestore.current = step;
        firstRunOptions.open(step);
      }} />;
    if (currentStep.id === 'gaming-display') return <DisplaysStep stepNumber={stepNumber} displays={displays} gamingProfiles={profiles} selectedProfileName={selectedProfileName} prefillFromSelectedProfile={isEditingSection} onDraftChange={displayDraftChange} validationState={displayValidationState} onValidationStateChange={setDisplayValidationState} isRefreshingDisplays={isRefreshingDisplays} isDisplaySettling={isDisplaySettling} displayListError={displayListError} refreshDisplays={refreshDisplays} />;
    if (currentStep.id === 'work-display') {
      const editor = <DisplaysStep stepNumber={stepNumber} displays={displays} gamingProfiles={[]} selectedProfileName="" prefillFromSelectedProfile={isEditingSection} onDraftChange={() => undefined} validationState={displayValidationState} onValidationStateChange={setDisplayValidationState} isRefreshingDisplays={isRefreshingDisplays} isDisplaySettling={isDisplaySettling} displayListError={displayListError} refreshDisplays={refreshDisplays} displayMode="work" isFirstRun={isVeryFirstConfiguration} workModeLayout={workModeLayout} workModeSavedLayout={isVeryFirstConfiguration ? detectedLayout ?? workModeSavedLayout : workModeSavedLayout} onWorkModeDraftChange={onWorkModeDraftChange} />;
      return isVeryFirstConfiguration ? <FirstRunLayoutStep layout={workModeLayout}
        canRead={!isDisplaySettling && !isRefreshingDisplays} disabled={isSaving} onCapture={captureReturnLayout}
        detected={workModeLayout === detectedLayout} editing={editingReturnLayout} onEdit={() => setEditingReturnLayout(true)}
        editor={editor} /> : editor;
    }
    if (currentStep.id === 'launcher') {
      const profile = profiles.find(item => item.name === selectedProfileName);
      return <LauncherStep key={profile?.id ?? selectedProfileName} stepNumber={stepNumber}
        launcher={profile?.application ?? launcher} removeLauncher={() => updateProfileLauncher('None')}
        applications={profile?.applications ?? []} onChange={updateProfileApplications}
        displays={applicationDisplays.length ? applicationDisplays : (profile ? (profile.displayTopology ?? topologyFromLegacy(profile.layout)).displays : [])}
        disabled={!profile} />;
    }
    if (currentStep.id === 'profile-behaviour') return <ProfileBehaviourStep stepNumber={stepNumber} selectedProfileName={selectedProfileName} gamingBehaviour={gamingBehaviour} onChangeBehaviourFlag={onChangeGamingBehaviour} />;
    if (currentStep.id === 'work-behaviour') return <WorkBehaviourStep stepNumber={stepNumber} behaviour={workBehaviour} setBehaviour={setWorkBehaviour} />;
    if (currentStep.id === 'work-shortcuts') return <ControllerStep stepNumber={stepNumber} selectedProfileName={t('setup.workMode')} isWorkMode hotkeys={hotkeys} hotkeyValidationError={profileHotkeyValidationError} onHotkeyValidationErrorChange={onHotkeyValidationErrorChange} controllerShortcut={workModeControllerShortcut} controllerValidationError={profileControllerValidationError} controllerStatus={controllerStatus} captureSuccessButtons={captureSuccessButtons} rejectedControllerButtons={rejectedControllerButtons} onControllerValidationErrorChange={onControllerValidationErrorChange} controllerNotice={controllerNotice} onStartControllerCapture={() => startControllerCapture('WorkMode')} onCancelControllerCapture={cancelControllerCapture} onRemoveControllerShortcut={removeWorkControllerShortcut} onRemoveHotkey={removeWorkHotkey} onChangeHotkey={(_, value) => changeWorkHotkey(value)} />;
    if (currentStep.id === 'controller') return <ControllerStep stepNumber={stepNumber} selectedProfileName={selectedProfileName} hotkeys={hotkeys} hotkeyValidationError={profileHotkeyValidationError} onHotkeyValidationErrorChange={onHotkeyValidationErrorChange} controllerShortcut={profileControllerShortcut} controllerValidationError={profileControllerValidationError} controllerStatus={controllerStatus} captureSuccessButtons={captureSuccessButtons} rejectedControllerButtons={rejectedControllerButtons} onControllerValidationErrorChange={onControllerValidationErrorChange} controllerNotice={controllerNotice} onStartControllerCapture={() => startControllerCapture(selectedProfileName)} onCancelControllerCapture={cancelControllerCapture} onRemoveControllerShortcut={removeProfileControllerShortcut} onRemoveHotkey={removeProfileHotkey} onChangeHotkey={(_, value) => changeProfileHotkey(value)} />;
    if (currentStep.id === 'app-behaviour') return <AppBehaviourStep stepNumber={stepNumber} finishOptions={finishOptions} setFinishOptions={setFinishOptions} language={language} setLanguage={setLanguage} showLanguageSelector={!isVeryFirstConfiguration} profiles={profiles} />;
    return null;
  };

  if (isVeryFirstConfiguration) {
    const canSaveLayout = workModeLayout !== null && activeLayoutForSetup(workModeLayout) !== null;
    const isLayoutStep = currentStep.id === 'work-display';
    const isEditingLayout = isLayoutStep && editingReturnLayout;
    const cannotContinue = ((isLayoutStep || (isLastStep && !optionalEditor)) && !canSaveLayout)
      || ((currentStep.id === 'work-shortcuts' || isLastStep) && hasShortcutValidationError);
    return <main className="app-shell first-run-window" onKeyDown={(event) => {
      if (showOptionalDialog && event.key === 'Escape') {
        event.preventDefault();
        closeOptionalDialog();
      }
    }}>
      <section className="first-run-frame" aria-label={t('setup.firstRun')}>
        <header className="first-run-progress">
          <ol className="first-run-steps" aria-label={t('setup.firstRun')} role="list">
            {sidebarSteps.map((step, index) => <li
              className={index < resolvedFlowPosition ? 'is-complete' : undefined}
              aria-current={index === resolvedFlowPosition ? 'step' : undefined}
              key={step.id}
            ><span className="first-run-step-marker" aria-hidden="true">{index < resolvedFlowPosition ? <UiIcon name="check" size={16} /> : index + 1}</span><span>{step.title}</span></li>)}
          </ol>
        </header>
        {optionalEditor || isEditingLayout ? null : <div className="first-run-scene" aria-hidden="true"><img src={landscape} alt="" draggable={false} /></div>}
        <div className="first-run-content hide-step-eyebrows" key={currentStep.id} ref={firstRunContent}
          tabIndex={optionalEditor || isLastStep ? -1 : undefined} inert={showOptionalDialog}
          role={isLastStep ? 'region' : undefined}
          aria-label={isLastStep ? t(currentStep.id === 'summary' ? 'setup.firstRunSummary' : currentStep.id === 'work-shortcuts' ? 'setup.firstRunShortcuts' : 'setup.appBehaviour') : undefined}>{renderStep()}</div>
        <footer className="first-run-footer" inert={showOptionalDialog}>
          <div className="first-run-nav">
            {canGoBack ? <button className="secondary-button" type="button" disabled={isSaving} ref={optionalEditor ? optionalBackButton : undefined} onClick={() => {
              if (optionalEditor) {
                if (firstRunOptions.hasChanges) setShowOptionalDialog(true);
                else returnFromOptionalEditor(false);
              } else if (isEditingLayout) setEditingReturnLayout(false);
              else requestNavigation('goBack');
            }}>{t(isEditingLayout ? 'setup.reviewLayout' : 'setup.back')}</button> : null}
            <button className="primary-button first-run-next" type="button" disabled={isSaving || cannotContinue} onClick={() => {
              if (optionalEditor) {
                returnFromOptionalEditor(false);
                return;
              }
              if (isEditingLayout) setEditingReturnLayout(false);
              requestNavigation('goNext');
            }}>
              {t(isSaving ? 'setup.saving' : optionalEditor ? 'setup.saveChanges' : isLastStep ? 'setup.saveReturnLayout' : 'setup.next')}
            </button>
          </div>
        </footer>
        <MotionDialog open={showOptionalDialog} titleId="first-run-unsaved-title">
          <h3 id="first-run-unsaved-title">{t('setup.unsavedTitle')}</h3>
          <p>{t('setup.unsavedMessage')}</p>
          <div className="dialog-actions">
            <button ref={optionalDialogCancel} className="secondary-button" type="button" onClick={closeOptionalDialog}>{t('setup.overwriteCancel')}</button>
            <button className="danger-button secondary-button" type="button" onClick={() => returnFromOptionalEditor(true)}>{t('setup.unsavedDiscard')}</button>
            <button className="primary-button" type="button" disabled={hasShortcutValidationError} onClick={() => returnFromOptionalEditor(false)}>{t('setup.unsavedSave')}</button>
          </div>
        </MotionDialog>
      </section>
    </main>;
  }

  const sectionName = t(isCreatingProfileFlow ? 'dashboard.addProfile' : 'setup.globalSettingsSidebar');
  const isDisplayEditor = currentStep.id === 'gaming-display' || currentStep.id === 'work-display';
  return <main className="app-shell"><section className="setup-window" aria-label={sectionName}>
    <nav className="brand-panel" aria-label={sectionName}>
      <ol className="step-list" role="list">
        {sidebarSteps.map((step, index) => {
          const current = index === resolvedFlowPosition;
          const complete = isCreatingProfileFlow && index < resolvedFlowPosition;
          const icon = sectionIcons[step.id];
          const hasArt = !isCreatingProfileFlow && categoryIcons.has(icon);
          const marker = isCreatingProfileFlow
            ? (complete ? <UiIcon name="check" size={16} /> : index + 1)
            : hasArt ? <AppIcon name={icon as AppIconName} size={26} /> : <UiIcon name={icon as UiIconName} size={17} />;
          return <li className="step-item" key={step.id}>
            <button type="button" className={`step-button${complete ? ' is-complete' : ''}`}
              disabled={!canSelectSidebarStep}
              aria-current={current ? 'step' : undefined}
              aria-label={complete ? t('setup.completedStep', { step: step.title }) : undefined}
              onClick={() => void handleSidebarStepSelect(step.id)}>
              <span className={`step-marker${hasArt ? ' step-marker--art' : ''}`} aria-hidden="true">{marker}</span>
              <span className="step-label">{step.title}</span>
            </button>
          </li>;
        })}
      </ol>
    </nav>
    <div className="setup-main wizard-main hide-step-eyebrows"><section ref={pageRef} className={`setup-page${isDisplayEditor ? ' setup-page--display-editor' : ''}`}>{isDisplayEditor ? renderStep() : <ViewportContent>{renderStep()}</ViewportContent>}</section>
      <footer className="setup-footer">
        {isNonFirstRunEditingSession ? (
          <>
            <div className="footer-actions-left"><button className="secondary-button" type="button" disabled={isSaving} onClick={() => requestNavigation('returnToDashboard')}><UiIcon name="dashboard" size={15} />{t('setup.goToDashboard')}</button></div>
            <span className="setup-footer-gap" aria-hidden="true" />
            <div className="footer-actions-right"><button className="primary-button" type="button" disabled={isSaving || hasShortcutValidationError} onClick={saveAndReturnToDashboard}><UiIcon name="save" size={15} />{isSaving ? t('setup.saving') : t('setup.saveChanges')}</button></div>
          </>
        ) : isEditingSection ? (
          <>
            <div className="footer-actions-left"><button className="secondary-button" type="button" disabled={!canGoBack || isSaving} onClick={() => requestNavigation('goBack')}><UiIcon name="layout" size={15} />{t('setup.back')}</button><button className="secondary-button" type="button" disabled={isSaving} onClick={() => requestNavigation('returnToDashboard')}><UiIcon name="dashboard" size={15} />{t('setup.goToDashboard')}</button></div>
            <span className="setup-footer-gap" aria-hidden="true" />
            <div className="footer-actions-right"><button className="secondary-button" type="button" disabled={isSaving || isLastStep} onClick={() => requestNavigation('goNext')}><UiIcon name="play" size={15} />{t('setup.next')}</button><button className="primary-button" type="button" disabled={isSaving || hasShortcutValidationError} onClick={saveAndReturnToDashboard}><UiIcon name="save" size={15} />{isSaving ? t('setup.saving') : t('setup.saveChanges')}</button></div>
          </>
        ) : (
          <>
            <div className="footer-actions-left"><button className="secondary-button" type="button" disabled={!canGoBack || isSaving} onClick={() => requestNavigation('goBack')}><UiIcon name="layout" size={15} />{t('setup.back')}</button>{isCreatingProfileFlow ? <button className="secondary-button" type="button" disabled={isSaving} onClick={() => requestNavigation('returnToDashboard')}><UiIcon name="dashboard" size={15} />{t('setup.goToDashboard')}</button> : null}</div>
            <span className="setup-footer-gap" aria-hidden="true" />
            <div className="footer-actions-right">
              {isCreatingProfileFlow && !isLastStep ? <button className="secondary-button" type="button" disabled={isSaving || hasShortcutValidationError} onClick={saveAndReturnToDashboard}>{t('setup.saveProfile')}</button> : null}
              <button className="primary-button" type="button" disabled={isSaving || (isLastStep && hasShortcutValidationError)} onClick={() => requestNavigation('goNext')}>
                <UiIcon name={isLastStep ? 'save' : 'play'} size={15} />{isSaving ? t('setup.saving') : isLastStep ? t('setup.saveProfile') : t('setup.next')}
              </button>
            </div>
          </>
        )}
      </footer>
      <MotionDialog open={showOverwriteProfileDialog} titleId="overwrite-profile-dialog-title"><h3 id="overwrite-profile-dialog-title">{t('setup.overwriteTitle')}</h3><p>{t('setup.overwriteMessage')}</p><div className="dialog-actions"><button className="secondary-button" type="button" onClick={() => { if (pendingOverwriteProfileAction === 'save-then-continue') setPendingNavigationAction(null); setShowOverwriteProfileDialog(false); setPendingOverwriteProfileAction(null); }}>{t('setup.overwriteCancel')}</button><button className="primary-button" type="button" onClick={() => void handleOverwriteConfirm()}>{t('setup.overwriteConfirm')}</button></div></MotionDialog>
      <MotionDialog open={showUnsavedDialog} titleId="unsaved-dialog-title"><h3 id="unsaved-dialog-title">{t('setup.unsavedTitle')}</h3><p>{t('setup.unsavedMessage')}</p><div className="dialog-actions"><button className="secondary-button" type="button" onClick={() => setShowUnsavedDialog(false)}>{t('setup.overwriteCancel')}</button><button className="danger-button secondary-button" type="button" onClick={() => void handleUnsavedDiscard()}>{t('setup.unsavedDiscard')}</button><button className="primary-button" type="button" disabled={hasShortcutValidationError} onClick={() => void handleUnsavedSave()}>{t('setup.unsavedSave')}</button></div></MotionDialog>
    </div>
  </section></main>;
}
