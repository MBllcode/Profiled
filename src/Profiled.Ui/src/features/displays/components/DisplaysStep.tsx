import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { DisplayDeviceInfo, DisplayLayoutProfile, DisplayLayoutSnapshot, DisplayModeInfo, DisplayModeQueryResult, GamingProfileDisplayTopology, ProfileDisplayTarget } from '../../../bridge/contracts';
import { normalizeGamingProfileName } from '../../profiles/utils';
import { computeTopologyBounds, createCanvasTransform, getDockingGuides, rectFromPosition, rectToCanvas, snapAndResolve, type CanvasTransform, type GeometryRect } from '../geometry';
import { areTopologiesEqual, deduplicatePhysicalDisplays, formatDisplayResolution, getProfileTopology, getRefreshPolicy, getRefreshSelectionState, getTopologyEditorErrors, hasValidFixedRefresh, isSameProfileDisplay, normalizeCanvasTopology, normalizeTopologyPrimary, profileTargetForAddition, topologyFromLegacy } from '../displayTopology';
import { DisplayTileLabels } from './DisplayTileLabels';
import { sendBridgeCommand } from '../../../bridge/webViewBridge';
import { PageHeader, UiIcon } from '../../../shared/ui/UiPrimitives';

type DisplayValidationState = { showNameError: boolean; showSelectionError: boolean };
type DragState = { identityKey: string; startX: number; startY: number; startRect: GeometryRect; currentRect: GeometryRect; transform: CanvasTransform; topologyRects: GeometryRect[]; hasMoved: boolean };

type DisplaysStepProps = {
  stepNumber: number;
  displays: DisplayDeviceInfo[];
  gamingProfiles: DisplayLayoutProfile[];
  selectedProfileName: string;
  prefillFromSelectedProfile: boolean;
  onDraftChange: (profileName: string, topology: GamingProfileDisplayTopology) => void;
  validationState: DisplayValidationState;
  onValidationStateChange: (state: DisplayValidationState) => void;
  isRefreshingDisplays: boolean;
  isDisplaySettling: boolean;
  displayListError: string | null;
  refreshDisplays: () => Promise<void>;
  displayMode?: 'gaming' | 'work';
  isFirstRun?: boolean;
  workModeLayout?: DisplayLayoutSnapshot | null;
  workModeSavedLayout?: DisplayLayoutSnapshot | null;
  onWorkModeDraftChange?: (topology: GamingProfileDisplayTopology) => void;
};

export function DisplaysStep({
  stepNumber,
  displays,
  gamingProfiles,
  selectedProfileName,
  prefillFromSelectedProfile,
  onDraftChange,
  validationState,
  onValidationStateChange,
  isRefreshingDisplays,
  isDisplaySettling,
  displayListError,
  refreshDisplays,
  displayMode = 'gaming',
  isFirstRun = false,
  workModeLayout = null,
  workModeSavedLayout = null,
  onWorkModeDraftChange
}: DisplaysStepProps) {
  const { t } = useTranslation();
  const workModeProfile = useMemo(() => displayMode === 'work' && (workModeSavedLayout ?? workModeLayout)
    ? { name: t('setup.workMode'), layout: (workModeSavedLayout ?? workModeLayout)!, displayTopology: topologyFromLegacy((workModeSavedLayout ?? workModeLayout)!) }
    : null, [displayMode, t, workModeSavedLayout, workModeLayout]);
  const selectedProfile = workModeProfile ?? gamingProfiles.find((profile) => profile.name === selectedProfileName) ?? null;
  const [profileName, setProfileName] = useState('');
  const [topology, setTopology] = useState<GamingProfileDisplayTopology>({ displays: [] });
  const [selectedIdentityKey, setSelectedIdentityKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedDisplayModes, setSelectedDisplayModes] = useState<DisplayModeInfo[]>([]);
  const lastPrefillKeyRef = useRef<string | null>(null);

  const prefillKey = useMemo(() => {
    if ((displayMode !== 'work' && !prefillFromSelectedProfile) || !selectedProfile) return null;
    const layout = displayMode === 'work' ? workModeSavedLayout ?? selectedProfile.layout : selectedProfile.layout;
    return `${displayMode}:${selectedProfile.name}:${layout.id}:${layout.capturedAt}`;
  }, [displayMode, prefillFromSelectedProfile, selectedProfile, workModeSavedLayout]);

  useEffect(() => {
    if (!validationState.showSelectionError) return;
    const timeoutId = window.setTimeout(() => {
      onValidationStateChange({ ...validationState, showSelectionError: false });
    }, 2600);
    return () => window.clearTimeout(timeoutId);
  }, [onValidationStateChange, validationState]);

  useEffect(() => {
    // The first-run editor publishes its draft back to workModeLayout after every edit.
    // Hydrating that draft again would reset selection and discard editor-only values.
    if (isFirstRun && lastPrefillKeyRef.current !== null) return;
    if ((displayMode !== 'work' && !prefillFromSelectedProfile) || !selectedProfile || !prefillKey) {
      lastPrefillKeyRef.current = isFirstRun ? 'empty-work-layout' : null;
      return;
    }
    if (lastPrefillKeyRef.current === prefillKey) return;
    lastPrefillKeyRef.current = prefillKey;

    const sourceLayout = displayMode === 'work' ? workModeLayout ?? selectedProfile.layout : selectedProfile.layout;
    const nextTopology = displayMode === 'work'
      ? normalizeCanvasTopology(topologyFromLegacy(sourceLayout))
      : getProfileTopology(selectedProfile);
    setProfileName(selectedProfile.name);
    setTopology(nextTopology);
    setSelectedIdentityKey(identityKey(nextTopology.displays[0]?.identity));
    if (displayMode !== 'work') onDraftChange(selectedProfile.name, nextTopology);
    else if (!areTopologiesEqual(nextTopology, topologyFromLegacy(sourceLayout))) onWorkModeDraftChange?.(nextTopology);
    onValidationStateChange({ showNameError: false, showSelectionError: false });
  }, [displayMode, isFirstRun, onDraftChange, onValidationStateChange, onWorkModeDraftChange, prefillFromSelectedProfile, prefillKey, selectedProfile, workModeLayout]);

  const selectedTarget = topology.displays.find((display) => identityKey(display.identity) === selectedIdentityKey) ?? topology.displays[0] ?? null;
  const topologyErrors = getTopologyEditorErrors(topology, t);
  const resetTopology = isFirstRun
    ? workModeSavedLayout ? normalizeCanvasTopology(topologyFromLegacy(workModeSavedLayout)) : { displays: [] }
    : selectedProfile ? normalizeCanvasTopology(getProfileTopology(selectedProfile)) : { displays: [] };
  const canResetCanvas = !areTopologiesEqual(topology, resetTopology);
  const logicalDisplays = useMemo(() => deduplicatePhysicalDisplays(displays), [displays]);
  const availableDisplays = logicalDisplays.filter((display) => !topology.displays.some((target) => isSameProfileDisplay(target, { identity: display.identity, knownPhysicalDisplayId: display.knownPhysicalDisplayId })));

  useEffect(() => {
    let cancelled = false;
    const observed = selectedTarget ? logicalDisplays.find((display) => isSameProfileDisplay(display, selectedTarget)) : null;
    if (!selectedTarget || !observed || !observed.isEnabled) {
      setSelectedDisplayModes([]);
      return () => { cancelled = true; };
    }
    void sendBridgeCommand<DisplayModeQueryResult>('getDisplayModes', { identity: selectedTarget.identity }).then((result) => {
      if (!cancelled) setSelectedDisplayModes(result.modes.filter((mode) => mode.width === selectedTarget.width && mode.height === selectedTarget.height));
    }).catch(() => {
      if (!cancelled) setSelectedDisplayModes([]);
    });
    return () => { cancelled = true; };
  }, [logicalDisplays, selectedTarget?.identity, selectedTarget?.knownPhysicalDisplayId, selectedTarget?.width, selectedTarget?.height]);

  function commitTopology(nextTopology: GamingProfileDisplayTopology) {
    setTopology(nextTopology);
    if (displayMode === 'work') onWorkModeDraftChange?.(nextTopology);
    else onDraftChange(profileName, nextTopology);
    setActionError(null);
  }

  function updateProfileName(value: string) {
    // The field keeps the text as typed, so a space can be followed by the next word; it is tidied when saved.
    setProfileName(value);
    if (displayMode === 'work') onWorkModeDraftChange?.(topology);
    else onDraftChange(value, topology);
    if (normalizeGamingProfileName(value) && validationState.showNameError) onValidationStateChange({ ...validationState, showNameError: false });
  }

  function updateTarget(target: ProfileDisplayTarget, patch: Partial<ProfileDisplayTarget>) {
    const nextDisplays = topology.displays.map((display) => ({
      ...display,
      ...(patch.isPrimary && !isSameProfileDisplay(display, target) ? { isPrimary: false } : {}),
      ...(isSameProfileDisplay(display, target) ? patch : {})
    }));
    commitTopology(normalizeTopologyPrimary({ displays: nextDisplays }));
  }

  function removeTarget(target: ProfileDisplayTarget) {
    const remaining = topology.displays.filter(display => !isSameProfileDisplay(display, target));
    if (selectedIdentityKey === identityKey(target.identity)) {
      setSelectedIdentityKey(identityKey(remaining[0]?.identity));
    }
    commitTopology(normalizeTopologyPrimary({ displays: remaining }));
  }

  async function addDisplay(display: DisplayDeviceInfo) {
    if (topology.displays.some((existing) => isSameProfileDisplay(existing, { identity: display.identity, knownPhysicalDisplayId: display.knownPhysicalDisplayId }))) {
      return;
    }
    const isFirstDisplay = topology.displays.length === 0;
    let modes: DisplayModeInfo[] = [];
    try {
      const result = await sendBridgeCommand<DisplayModeQueryResult>('getDisplayModes', { identity: display.identity });
      modes = result.modes;
    } catch {
      modes = [];
    }
    const target = profileTargetForAddition(display, modes, isFirstDisplay, topology.displays);
    if (target.width <= 0 || target.height <= 0) {
      setActionError(t('profile.displayResolutionUnavailable'));
      return;
    }
    const nextTopology = normalizeTopologyPrimary({ displays: [...topology.displays, target] });
    setSelectedIdentityKey(identityKey(display.identity));
    commitTopology(nextTopology);
  }

  async function useCurrentLayout() {
    try {
      setActionError(null);
      const current = await sendBridgeCommand<DisplayLayoutSnapshot>('captureDisplayLayout');
      const nextTopology = topologyFromLegacy(current);
      setSelectedIdentityKey(identityKey(nextTopology.displays[0]?.identity));
      commitTopology(nextTopology);
    } catch (reason: unknown) {
      setActionError(reason instanceof Error ? reason.message : t('profile.displayLoadError'));
    }
  }

  function resetCanvas() {
    setSelectedIdentityKey(identityKey(resetTopology.displays[0]?.identity));
    commitTopology(resetTopology);
    onValidationStateChange({ showNameError: false, showSelectionError: false });
  }

  const selectedDisplay = selectedTarget ? logicalDisplays.find(display => isSameProfileDisplay(selectedTarget, display)) : undefined;

  return (
    <div className="wizard-copy displays-step">
      {!isFirstRun ? <PageHeader category="displays" eyebrow={`${t('setup.step')} ${stepNumber}`} title={displayMode === 'work' ? t('setup.workModeDisplays') : t('setup.displays')} description={displayMode === 'work' ? t('setup.defaultDisplayLayoutDescription') : t('setup.profileSetup')} /> : null}
      <section className="settings-section display-topology-editor">
        {displayMode === 'gaming' ? <div className="display-profile-field">
          <label className="profile-name-label" htmlFor="profile-name-input">{t('profile.nameLabel')}</label>
          <input id="profile-name-input" className="text-input profile-name-input" type="text" value={profileName} onChange={(event) => updateProfileName(event.target.value)} onBlur={() => onValidationStateChange({ ...validationState, showNameError: !profileName.trim() })} aria-invalid={validationState.showNameError && !profileName.trim()} placeholder={t('profile.namePlaceholder')} />
        </div> : null}
        {displayMode !== 'work' && validationState.showNameError && !profileName.trim() ? <div className="field-validation-error" role="alert">{t('profile.nameRequired')}</div> : null}
        {isDisplaySettling ? <div className="display-settling-status" role="status" aria-live="polite"><span className="display-settling-spinner" aria-hidden="true" /> <span>{t('profile.displaySynchronizing')}</span></div> : null}
        {displayListError ? <p className="error-line display-error">{displayListError}</p> : null}
        {actionError ? <p className="error-line display-error">{actionError}</p> : null}
        <div className={`display-topology-layout display-canvas-workspace ${topology.displays.length === 0 ? 'is-empty' : ''}`}>
          <header className="display-workspace-header">
            <h3><UiIcon name="display" size={16} />{t('setup.displayWorkspace')}</h3>
            <div className="display-diagnostics-actions" role="group" aria-label={t('setup.layoutActions')}>
              <button className="secondary-button compact display-use-current" type="button" onClick={() => void useCurrentLayout()} title={t('profile.displayCurrentLayout')}><UiIcon name="layout" size={16} /><span className="display-action-label">{t('profile.displayCurrentLayout')}</span></button>
              <button className="secondary-button compact display-refresh-displays" type="button" disabled={isRefreshingDisplays} onClick={refreshDisplays} title={t('profile.displayRefreshList')}><UiIcon name="refresh" size={16} /><span className="display-action-label">{isRefreshingDisplays ? t('profile.displayRefreshListBusy') : t('profile.displayRefreshList')}</span></button>
              <button className="secondary-button compact display-reset-button" type="button" onClick={resetCanvas} disabled={!canResetCanvas} title={t('profile.resetDisplayCanvas')}><UiIcon name="undo" size={16} /><span className="display-action-label">{t('profile.resetDisplayCanvas')}</span></button>
            </div>
          </header>
          <DisplayTopologyCanvas topology={topology} selectedIdentityKey={selectedIdentityKey}
            resolveDisplayName={(target) => logicalDisplays.find((display) => isSameProfileDisplay(display, target))?.name || target.identity.friendlyName}
            onSelect={setSelectedIdentityKey} onMove={(target, positionX, positionY) => updateTarget(target, { positionX, positionY })}
            selectionCommands={selectedTarget ? <DisplaySelectionToolbar target={selectedTarget}
              onChange={patch => updateTarget(selectedTarget, patch)} onRemove={() => removeTarget(selectedTarget)} /> : null} />
          <DisplayPropertiesPanel target={selectedTarget} observed={selectedDisplay ?? null} modes={selectedDisplayModes} onChange={(patch) => selectedTarget && updateTarget(selectedTarget, patch)} />
        </div>
        {topology.displays.length > 0 ? <DisplayTopologyValidation errors={topologyErrors} showSelectionError={validationState.showSelectionError} /> : null}
        {availableDisplays.length > 0 ? <section className="display-inventory" aria-label={t('profile.displayHeading')}>
          <div className="display-inventory-list">
            {availableDisplays.map((display) => {
              const name = display.name || t('profile.displayUnknown');
              const state = t(display.catalogState === 'Unavailable' ? 'profile.displayStateUnavailable' : display.isEnabled ? 'profile.displayEnabled' : 'profile.displayDisabled');
              return <button className="display-inventory-item display-available-display" type="button" key={identityKey(display.identity)} onClick={() => void addDisplay(display)}>
                  <UiIcon name="display" size={20} className="display-available-icon" />
                  <span className="display-available-info">
                    <strong>{name}</strong>
                    <span className="display-available-meta">
                      <span>{formatDisplayResolution(display)}</span>
                      <span className="display-available-status" data-active={display.isEnabled && display.catalogState !== 'Unavailable'}>{state}</span>
                    </span>
                  </span>
                  <span className="display-add-action"><UiIcon name="plus" size={16} />{t('profile.addDisplay')}</span>
                </button>;
            })}
          </div>
        </section> : null}
      </section>
    </div>
  );
}

function DisplayTopologyCanvas({ topology, selectedIdentityKey, resolveDisplayName, onSelect, onMove, selectionCommands }: {
  topology: GamingProfileDisplayTopology;
  selectedIdentityKey: string | null;
  resolveDisplayName: (target: ProfileDisplayTarget) => string;
  onSelect: (key: string) => void;
  onMove: (target: ProfileDisplayTarget, positionX: number, positionY: number) => void;

  selectionCommands: ReactNode;
}) {
  const { t } = useTranslation();
  const dragRef = useRef<DragState | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ width: 760, height: 320 });
  const [dragPreview, setDragPreview] = useState<{ identityKey: string; rect: GeometryRect } | null>(null);
  const rects = topology.displays.map(display => rectFromPosition(display.positionX, display.positionY, display.width, display.height));
  const bounds = getBounds(topology.displays);
  const largestDisplayDimension = rects.reduce((largest, rect) => Math.max(largest, rect.width, rect.height), 0);
  const padding = Math.max(24, Math.min(72, Math.round(Math.min(viewport.width, viewport.height) * .16)));
  // The largest display may take a share of the canvas width (never less than the old fixed caps), so a large window
  // shows larger screens instead of a small layout floating in empty space.
  const singleDisplay = topology.displays.length === 1;
  const maxDisplaySize = Math.max(singleDisplay ? 360 : 440, viewport.width * (singleDisplay ? .45 : .55));
  const transform = createCanvasTransform(bounds, viewport.width, viewport.height, padding, largestDisplayDimension, maxDisplaySize);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const updateViewport = () => setViewport({ width: canvas.clientWidth, height: canvas.clientHeight });
    updateViewport();
    const observer = new ResizeObserver(updateViewport);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    function handlePointerMove(event: PointerEvent) {
      const drag = dragRef.current;
      if (!drag) return;
      const target = topology.displays.find((display) => identityKey(display.identity) === drag.identityKey);
      if (!target) return;
      const canvas = canvasRef.current;
      const pageScale = canvas && canvas.offsetWidth > 0 ? canvas.getBoundingClientRect().width / canvas.offsetWidth : 1;
      const deltaX = (event.clientX - drag.startX) / pageScale;
      const deltaY = (event.clientY - drag.startY) / pageScale;
      if (!drag.hasMoved && Math.hypot(deltaX, deltaY) < 5) return;
      drag.hasMoved = true;
      const desired = rectFromPosition(drag.startRect.left + deltaX / drag.transform.scale, drag.startRect.top + deltaY / drag.transform.scale, drag.startRect.width, drag.startRect.height);
      const otherRects = drag.topologyRects.filter((_, index) => topology.displays[index] && identityKey(topology.displays[index].identity) !== drag.identityKey);
      const resolved = snapAndResolve(desired, otherRects);
      drag.currentRect = resolved;
      setDragPreview({ identityKey: drag.identityKey, rect: resolved });
    }

    function finishDrag(commit: boolean) {
      const drag = dragRef.current;
      if (commit && drag?.hasMoved) {
        const target = topology.displays.find((display) => identityKey(display.identity) === drag.identityKey);
        if (target) onMove(target, Math.round(drag.currentRect.left), Math.round(drag.currentRect.top));
      }
      dragRef.current = null;
      setDragPreview(null);
    }

    function handlePointerUp() {
      finishDrag(true);
    }

    function handlePointerCancel() {
      finishDrag(false);
    }
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [onMove, topology.displays]);

  function beginDrag(event: React.PointerEvent, identity: ProfileDisplayTarget['identity'], index: number) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    onSelect(identityKey(identity));
    dragRef.current = { identityKey: identityKey(identity), startX: event.clientX, startY: event.clientY, startRect: rects[index], currentRect: rects[index], transform, topologyRects: rects, hasMoved: false };
  }

  const previewRect = dragPreview ? rectToCanvas(dragPreview.rect, transform) : null;
  const dockingGuides = dragPreview ? getDockingGuides(dragPreview.rect, rects.filter((_, index) => topology.displays[index] && identityKey(topology.displays[index].identity) !== dragPreview.identityKey)) : [];
  const canvas = <div ref={canvasRef} className={`display-topology-canvas ${topology.displays.length === 0 ? 'is-empty' : ''}`} aria-label={t('profile.topologyPreview')}>
    {topology.displays.map((display, index) => {
      const key = identityKey(display.identity);
      const topologyRect = dragPreview?.identityKey === key ? dragPreview.rect : rects[index];
      const visualRect = rectToCanvas(topologyRect, transform);
      const geometry = { left: visualRect.left, top: visualRect.top, width: visualRect.width, height: visualRect.height };
      const name = resolveDisplayName(display) || t('profile.displayUnknown');
      const isDragging = dragPreview?.identityKey === key;
      const isSelected = selectedIdentityKey === key;
      const node = <button className={`display-topology-node ${display.enabled ? '' : 'is-disabled'} ${display.isPrimary ? 'is-primary' : ''} ${isSelected ? 'is-selected' : ''} ${isDragging ? 'is-dragging' : ''}`} type="button" key={key} aria-pressed={isSelected} onClick={() => onSelect(key)} onPointerDown={(event) => beginDrag(event, display.identity, index)}>
        <DisplayTileLabels number={index + 1} name={name} resolution={display.width > 0 ? `${display.width} × ${display.height}` : t('profile.topologyUnknownMode')}
          primary={display.isPrimary ? t('profile.topologyPrimary') : undefined} />
      </button>;
      return <div className={`display-topology-tile${isDragging ? ' is-dragging' : ''}`} style={geometry} key={key}>{node}</div>;
    })}
    {previewRect ? <><div className="display-topology-preview" aria-hidden="true" style={{ left: `${previewRect.left}px`, top: `${previewRect.top}px`, width: `${previewRect.width}px`, height: `${previewRect.height}px` }} />{dockingGuides.map((guide, index) => guide.orientation === 'vertical'
      ? <div className="display-topology-guide is-vertical" aria-hidden="true" key={`vertical-${index}`} style={{ left: `${guide.position * transform.scale + transform.offsetX}px`, top: `${guide.start * transform.scale + transform.offsetY}px`, height: `${guide.length * transform.scale}px` }} />
      : <div className="display-topology-guide is-horizontal" aria-hidden="true" key={`horizontal-${index}`} style={{ left: `${guide.start * transform.scale + transform.offsetX}px`, top: `${guide.position * transform.scale + transform.offsetY}px`, width: `${guide.length * transform.scale}px` }} />)}</> : null}
    {topology.displays.length === 0 ? <p className="display-topology-empty">{t('profile.topologyEmpty')}</p> : null}
  </div>;

  return <div className="display-workspace-map">
    {selectionCommands}
    {canvas}
  </div>;
}


type DisplaySelectionProps = {
  observed?: DisplayDeviceInfo | null;
  onChange: (patch: Partial<ProfileDisplayTarget>) => void;
  onRemove: () => void;
};

function DisplaySelectionToolbar({ target, onChange, onRemove }: DisplaySelectionProps & { target: ProfileDisplayTarget }) {
  const { t } = useTranslation();
  return <div className="display-selection-toolbar" role="group" aria-label={t('setup.selectedDisplayActions')}>
      {target.isPrimary ?
        <span className="display-inspector-primary-state"><UiIcon name="star" size={16} />{t('profile.displayPrimary')}</span> :
        <button type="button" className="secondary-button compact display-inspector-primary" title={t('setup.makeDisplayPrimary')} disabled={!target.enabled} onClick={() => onChange({ isPrimary: true })}>
          <UiIcon name="star" size={16} />{t('setup.makeDisplayPrimaryShort')}
        </button>}
      <button type="button" className="secondary-button compact display-inspector-toggle" title={t(target.enabled ? 'setup.excludeDisplayFromLayout' : 'setup.includeDisplayInLayout')} onClick={() => onChange({ enabled: !target.enabled })}>
        <UiIcon name={target.enabled ? 'desktopOff' : 'display'} size={16} />{t(target.enabled ? 'setup.disableDisplayInLayout' : 'setup.enableDisplayInLayout')}
      </button>
      <button type="button" className="danger-button compact display-inspector-remove" title={t('setup.removeDisplayFromLayout')} onClick={onRemove}>
        <UiIcon name="trash" size={16} />{t('profile.removeDisplay')}
      </button>
  </div>;
}

function DisplayPropertiesPanel({ target, observed, modes, onChange }: Omit<DisplaySelectionProps, 'onRemove'> & {
  target: ProfileDisplayTarget | null;
  modes: DisplayModeInfo[];
}) {
  const { t } = useTranslation();
  if (!target) return null;

  const refreshState = getRefreshSelectionState(target, observed ?? null, modes);
  const refreshOptions = refreshState.modes;
  const isAutoHighest = getRefreshPolicy(target) === 'AutoHighest';
  const refreshPlaceholder = !observed
    ? t('profile.refreshNoData')
    : refreshState.unavailable
      ? t('profile.refreshUnavailable')
      : refreshOptions.length === 0
        ? t('profile.refreshPick')
        : undefined;
  const refreshHint = !observed ? t('profile.refreshMissingHint')
    : !observed.isEnabled && !isAutoHighest && hasValidFixedRefresh(target) ? t('profile.refreshSavedHint') : '';

  const positionFields = <>
    <label>X<input aria-label={t('profile.positionX')} className="text-input" type="number" value={target.positionX} onFocus={event => event.target.select()} onChange={event => onChange({ positionX: Math.round(Number(event.target.value)) })} /></label>
    <label>Y<input aria-label={t('profile.positionY')} className="text-input" type="number" value={target.positionY} onFocus={event => event.target.select()} onChange={event => onChange({ positionY: Math.round(Number(event.target.value)) })} /></label>
  </>;
  const resolutionFields = <>
    <label>{t('profile.width')}<input className="text-input" type="number" min="1" value={target.width} onFocus={event => event.target.select()} onChange={event => onChange({ width: Math.round(Number(event.target.value)), fixedRefreshRateNumerator: 0, fixedRefreshRateDenominator: 0, refreshRateNumerator: 0, refreshRateDenominator: 0 })} /></label>
    <label>{t('profile.height')}<input className="text-input" type="number" min="1" value={target.height} onFocus={event => event.target.select()} onChange={event => onChange({ height: Math.round(Number(event.target.value)), fixedRefreshRateNumerator: 0, fixedRefreshRateDenominator: 0, refreshRateNumerator: 0, refreshRateDenominator: 0 })} /></label>
  </>;

  const refreshControl = <div className="display-refresh-field">
    <div className="display-refresh-select">
      <select id="display-refresh-rate" className="text-input" title={refreshHint || undefined}
        value={resolveRefreshSelectionKey(target, refreshOptions)} disabled={!isAutoHighest && refreshState.disabled}
        onChange={event => {
          if (event.target.value === 'auto') {
            onChange({ refreshPolicy: 'AutoHighest', fixedRefreshRateNumerator: 0, fixedRefreshRateDenominator: 0, refreshRateNumerator: 0, refreshRateDenominator: 0 });
            return;
          }
          const mode = refreshOptions.find(candidate => modeKey(candidate) === event.target.value);
          if (mode) onChange({ refreshPolicy: 'Fixed', fixedRefreshRateNumerator: mode.refreshRateNumerator, fixedRefreshRateDenominator: mode.refreshRateDenominator, refreshRateNumerator: 0, refreshRateDenominator: 0 });
        }}>
        <option value="auto">{t('profile.refreshAuto')}</option>
        {refreshOptions.map(mode => <option key={modeKey(mode)} value={modeKey(mode)}>{formatRefresh(mode.refreshRateHz)}</option>)}
        {!isAutoHighest && refreshOptions.length === 0 && hasValidFixedRefresh(target) ? <option value={fixedModeKey(target)}>{formatRefresh((target.fixedRefreshRateNumerator ?? 0) / (target.fixedRefreshRateDenominator ?? 1))}</option> : null}
        {refreshOptions.length === 0 && !hasValidFixedRefresh(target) && !isAutoHighest ? <option value="" disabled>{refreshPlaceholder}</option> : null}
      </select>
      <span className="display-refresh-chevron" aria-hidden="true" />
    </div>
  </div>;

  const name = observed?.name || target.identity.friendlyName || t('profile.displayUnknown');
  const connection = (observed?.connectionTechnology || t('profile.displayConnectionUnknown'))
    + (observed?.catalogState === 'Unavailable' ? ` · ${t('profile.displayStateUnavailable')}` : '');
  return <section className="display-parameter-bar" aria-label={t('profile.displayProperties')}>
    <div className="display-parameter-section">
      <span className="display-parameter-heading">{t('setup.selectedDisplay')}</span>
      <div className="display-parameter-identity">
        <UiIcon name="display" size={20} />
        <div>
          <strong title={name}>{name}</strong>
          <span title={connection}>{connection}</span>
        </div>
      </div>
    </div>
    <div className="display-parameter-section" role="group" aria-labelledby="display-position-heading">
      <span id="display-position-heading" className="display-parameter-heading">{t('setup.displayPosition')}</span>
      <div className="display-parameter-fields">{positionFields}</div>
    </div>
    <div className="display-parameter-section" role="group" aria-labelledby="display-resolution-heading">
      <span id="display-resolution-heading" className="display-parameter-heading">{t('setup.displayResolution')}</span>
      <div className="display-parameter-fields">{resolutionFields}</div>
    </div>
    <div className="display-parameter-section">
      <label className="display-parameter-heading" htmlFor="display-refresh-rate">{t('profile.refresh')}</label>
      {refreshControl}
    </div>
  </section>;
}

function modeKey(mode: Pick<ProfileDisplayTarget, 'refreshRateNumerator' | 'refreshRateDenominator'>) {
  return `${mode.refreshRateNumerator}/${mode.refreshRateDenominator}`;
}

function fixedModeKey(target: Pick<ProfileDisplayTarget, 'fixedRefreshRateNumerator' | 'fixedRefreshRateDenominator'>) {
  return `${target.fixedRefreshRateNumerator ?? 0}/${target.fixedRefreshRateDenominator ?? 0}`;
}

function resolveRefreshSelectionKey(target: ProfileDisplayTarget, modes: DisplayModeInfo[]) {
  if (getRefreshPolicy(target) === 'AutoHighest') return 'auto';
  const fixedMode = modes.find((candidate) => Math.abs(candidate.refreshRateHz - (target.fixedRefreshRateNumerator ?? 0) / (target.fixedRefreshRateDenominator || 1)) <= 0.25);
  return fixedMode ? modeKey(fixedMode) : fixedModeKey(target);
}

function formatRefresh(refreshRate: number) {
  return Number.isInteger(refreshRate) ? `${refreshRate} Hz` : `${refreshRate.toFixed(2)} Hz`;
}

function DisplayTopologyValidation({ errors, showSelectionError }: { errors: string[]; showSelectionError: boolean }) {
  const { t } = useTranslation();
  if (!showSelectionError && errors.length === 0) return null;
  const fallbackMissing = t('profile.validationMinDisplays');
  return <div className="display-topology-validation" role="alert">{(showSelectionError ? [fallbackMissing, ...errors] : errors).filter((error, index, all) => all.indexOf(error) === index).map((error) => <span key={error}>{error}</span>)}</div>;
}

function identityKey(identity: ProfileDisplayTarget['identity'] | undefined): string {
  if (!identity) return '';
  if (identity.adapterLuid !== 0 && identity.targetId !== 0) return `target:${identity.adapterLuid}:${identity.targetId}`;
  const monitorDevicePath = identity.monitorDevicePath?.trim();
  if (monitorDevicePath) return `path:${monitorDevicePath.toLowerCase()}`;

  return [
    identity.connectorInstance,
    identity.sourceId,
    identity.outputTechnology,
    identity.edidIdsValid ? identity.edidManufacturerId : 0,
    identity.edidIdsValid ? identity.edidProductCodeId : 0
  ].map(value => String(value ?? '').trim().toLowerCase()).join(':');
}

function getBounds(displays: ProfileDisplayTarget[]) {
  return computeTopologyBounds(displays.map(display => rectFromPosition(display.positionX, display.positionY, display.width, display.height)));
}
