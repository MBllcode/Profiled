export type StepId =
  | 'welcome'
  | 'gaming-display'
  | 'work-display'
  | 'launcher'
  | 'profile-behaviour'
  | 'work-behaviour'
  | 'work-shortcuts'
  | 'controller'
  | 'app-behaviour'
  | 'summary';

export type SetupMode = 'None' | 'FirstRun' | 'CreateProfile' | 'EditProfile' | 'EditGlobal';

export type SetupStep = { id: StepId; titleKey: string };
export type SettingsStepId = Exclude<StepId, 'welcome' | 'summary'>;
export type FirstRunOptionalStep = 'work-shortcuts' | 'app-behaviour';

export const steps: SetupStep[] = [
  { id: 'welcome', titleKey: 'language.selectorLabel' },
  { id: 'work-display', titleKey: 'setup.firstRunDisplays' },
  { id: 'work-behaviour', titleKey: 'globalSection.workBehaviour' },
  { id: 'work-shortcuts', titleKey: 'dashboard.returnShortcut' },
  { id: 'gaming-display', titleKey: 'dashboard.summaryScreen' },
  { id: 'launcher', titleKey: 'setup.launcherProfile' },
  { id: 'profile-behaviour', titleKey: 'dashboard.summaryBehaviour' },
  { id: 'controller', titleKey: 'dashboard.summaryShortcuts' },
  { id: 'app-behaviour', titleKey: 'setup.appBehaviour' },
  { id: 'summary', titleKey: 'setup.firstRunSummary' },
];

const firstRunSteps = steps.filter(step => ['welcome', 'work-display', 'summary'].includes(step.id));
export const PROFILE_STEPS = steps.filter((step) => ['gaming-display', 'launcher', 'profile-behaviour', 'controller'].includes(step.id));
export const GLOBAL_STEPS = steps.filter((step) => ['work-display', 'work-behaviour', 'work-shortcuts', 'app-behaviour'].includes(step.id));

export function isFirstRunOptionalStep(id: StepId): id is FirstRunOptionalStep {
  return id === 'work-shortcuts' || id === 'app-behaviour';
}

export function getSetupSteps(mode: SetupMode) {
  return mode === 'FirstRun' ? firstRunSteps : mode === 'EditGlobal' ? GLOBAL_STEPS : PROFILE_STEPS;
}

export function resolveSetupSteps(mode: SetupMode) {
  const activeSteps = getSetupSteps(mode);
  const activeStepIndexes = activeSteps.map((step) => steps.findIndex(entry => entry.id === step.id));
  return { activeSteps, activeStepIndexes };
}

export function resolveSetupStep(mode: SetupMode, stepIndex: number) {
  const { activeSteps, activeStepIndexes } = resolveSetupSteps(mode);
  const currentFlowPosition = activeStepIndexes.indexOf(stepIndex);
  const step = steps[stepIndex];
  const isOptionalEditor = mode === 'FirstRun' && step && isFirstRunOptionalStep(step.id);
  return {
    activeSteps,
    activeStepIndexes,
    currentStep: currentFlowPosition >= 0 || isOptionalEditor ? step : activeSteps[0],
    resolvedFlowPosition: isOptionalEditor ? activeStepIndexes.length - 1 : Math.max(0, currentFlowPosition),
  };
}
