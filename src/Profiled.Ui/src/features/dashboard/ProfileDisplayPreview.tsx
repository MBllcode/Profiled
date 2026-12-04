import { useLayoutEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { DisplayLayoutSnapshot, DisplayPathSnapshot, GamingProfileDisplayTopology } from '../../bridge/contracts';
import { getRefreshPolicy, isSameProfileDisplay } from '../displays/displayTopology';
import { computeTopologyBounds, rectFromPosition, type GeometryRect } from '../displays/geometry';
import { DisplayTileLabels } from '../displays/components/DisplayTileLabels';
import { motionTiming, reducedMotionQuery } from '../../shared/ui/motion';
import { attachPreviewTile, matchPreviewTiles, previewMotionsOverlap, previewOverlapEnd, type PreviewMotion } from './previewGeometry';

type PreviewTile = {
  node: HTMLElement;
  rect: GeometryRect;
  primary: boolean;
  motion?: PreviewMotion & { animation: Animation };
  presence?: { from: number; startOffset?: number; animation: Animation };
};

function displayKey(display: DisplayPathSnapshot) {
  const { identity, knownPhysicalDisplayId } = display;
  if (knownPhysicalDisplayId) return `display:${knownPhysicalDisplayId.toLowerCase()}`;
  if (identity.monitorDevicePath?.trim()) return `path:${identity.monitorDevicePath.trim().toLowerCase()}`;
  if (identity.adapterLuid && identity.targetId) return `target:${identity.adapterLuid}:${identity.targetId}`;
  return '';
}

function getPreview(layout: DisplayLayoutSnapshot) {
  const displays = layout.displays.filter(display => display.isActive && display.width > 0 && display.height > 0);
  const keys = displays.map(displayKey);
  const tiles = displays.map((display, index) => ({
    display,
    key: keys[index] && keys.indexOf(keys[index]) === keys.lastIndexOf(keys[index])
      ? keys[index]
      : `unidentified:${layout.id}:${index}`,
    rect: rectFromPosition(display.positionX, display.positionY, display.width, display.height)
  }));
  return { tiles, bounds: computeTopologyBounds(tiles.map(tile => tile.rect)) };
}

function measureTiles(map: HTMLElement): Map<string, PreviewTile> {
  const { left, top } = map.getBoundingClientRect();
  return new Map([...map.querySelectorAll<HTMLElement>('[data-display-key]')].map(node => {
    const rect = node.getBoundingClientRect();
    return [node.dataset.displayKey!, {
      node,
      primary: node.querySelector('.dashboard-display-shape.is-primary') !== null,
      rect: { left: rect.left - left, top: rect.top - top, width: rect.width, height: rect.height }
    }] as const;
  }));
}

function animationProgress(animation: Animation) {
  return animation.effect?.getComputedTiming().progress ?? (animation.playState === 'finished' ? 1 : 0);
}

function visibleRect(tile: PreviewTile): GeometryRect {
  const motion = tile.motion;
  if (!motion) return tile.rect;
  const progress = animationProgress(motion.animation);
  const interpolate = (axis: keyof GeometryRect) => motion.from[axis] + (motion.to[axis] - motion.from[axis]) * progress;
  return { left: interpolate('left'), top: interpolate('top'), width: interpolate('width'), height: interpolate('height') };
}

const stationary = (rect: GeometryRect): PreviewMotion => ({ from: rect, to: rect });
const hasMoved = ({ from, to }: PreviewMotion) => (['left', 'top', 'width', 'height'] as const).some(key => Math.abs(from[key] - to[key]) > .5);

function visibleOpacity(presence: PreviewTile['presence']) {
  if (!presence) return 1;
  const offset = presence.startOffset ?? 0;
  const progress = Math.max(0, (animationProgress(presence.animation) - offset) / (1 - offset));
  return presence.from + (1 - presence.from) * progress;
}

function visibleTiles(tiles: Map<string, PreviewTile>) {
  return new Map([...tiles].map(([key, tile]) => [key, {
    node: tile.node,
    primary: tile.primary,
    rect: visibleRect(tile),
    opacity: visibleOpacity(tile.presence)
  }]));
}

function animateGeometry(node: HTMLElement, { from, to }: PreviewMotion, timing: KeyframeAnimationOptions) {
  const x = from.left - to.left;
  const y = from.top - to.top;
  const shape = node.firstElementChild!;
  const label = node.lastElementChild!;
  return [
    shape.animate({ transform: [`translate(${x}px, ${y}px) scale(${from.width / to.width}, ${from.height / to.height})`, 'none'] }, timing),
    label.animate({
      left: [`${x}px`, '0px'], top: [`${y}px`, '0px'],
      width: [`${from.width}px`, `${to.width}px`], height: [`${from.height}px`, `${to.height}px`]
    }, timing)
  ];
}

/** The refresh rate the profile sets on a display: its fixed rate, or the highest one when that is the policy. */
function refreshLabel(display: DisplayPathSnapshot, topology: GamingProfileDisplayTopology | null | undefined,
  t: (key: string, options?: Record<string, unknown>) => string) {
  const target = topology?.displays.find(candidate => isSameProfileDisplay(candidate, display));
  const hz = (numerator?: number, denominator?: number) => numerator && denominator ? Math.round(numerator / denominator) : 0;
  if (target && getRefreshPolicy(target) === 'Fixed') {
    const fixed = hz(target.fixedRefreshRateNumerator, target.fixedRefreshRateDenominator);
    if (fixed > 0) return `${fixed} Hz`;
  }
  if (target && getRefreshPolicy(target) === 'AutoHighest') {
    const highest = hz(target.capabilityExpectation?.lastKnownGoodMaxRefreshNumerator, target.capabilityExpectation?.lastKnownGoodMaxRefreshDenominator);
    // Without a known highest rate the tile shows no refresh line rather than a vague "highest" label.
    return highest > 0 ? t('profile.refreshTileHighest', { hz: highest }) : undefined;
  }
  return display.refreshRateHz > 0 ? `${Math.round(display.refreshRateHz)} Hz` : undefined;
}

export function ProfileDisplayPreview({ layout, topology }: { layout: DisplayLayoutSnapshot; topology?: GamingProfileDisplayTopology | null }) {
  const { t } = useTranslation();
  const { tiles, bounds } = useMemo(() => getPreview(layout), [layout]);
  const stageRef = useRef<HTMLDivElement>(null);
  const exitsRef = useRef<HTMLDivElement>(null);
  const previous = useRef<Map<string, PreviewTile> | null>(null);
  const animations = useRef<Animation[]>([]);
  const reveal = useRef<Animation | null>(null);
  const lastWidth = useRef(0);
  const hasDisplays = tiles.length > 0;
  const wasVisible = useRef(hasDisplays);

  function stopMotion() {
    animations.current.forEach(animation => animation.cancel());
    animations.current = [];
    exitsRef.current?.replaceChildren();
  }

  useLayoutEffect(() => {
    const map = stageRef.current;
    if (!map) return;
    const preference = window.matchMedia(reducedMotionQuery);
    const reset = () => {
      stopMotion();
      reveal.current?.cancel();
      lastWidth.current = map.clientWidth;
      previous.current = measureTiles(map);
    };
    const observer = new ResizeObserver(() => {
      if (map.clientWidth !== lastWidth.current) reset();
    });
    observer.observe(map);
    preference.addEventListener('change', reset);
    return () => {
      observer.disconnect();
      preference.removeEventListener('change', reset);
      stopMotion();
      reveal.current?.cancel();
      previous.current = null;
    };
  }, [hasDisplays]);

  useLayoutEffect(() => {
    const map = stageRef.current;
    const exits = exitsRef.current;
    if (!map || !exits) return;
    const width = map.clientWidth;
    const before = width === lastWidth.current && previous.current && visibleTiles(previous.current);
    stopMotion();
    const after = measureTiles(map);
    previous.current = after;
    lastWidth.current = width;
    if (!before || window.matchMedia(reducedMotionQuery).matches) return;

    const style = getComputedStyle(map);
    const travel = motionTiming(style, '--motion-preview', '--ease-preview');
    const fade = motionTiming(style, '--motion-normal');
    const quickExit = motionTiming(style, '--motion-fast');
    const matches = matchPreviewTiles(before, after);
    const reused = new Set(matches.values());
    const paths = [...matches].map(([key, oldKey]) => ({ from: before.get(oldKey)!.rect, to: after.get(key)!.rect }));
    const removed = [...before].filter(([key]) => !reused.has(key)).map(([, tile]) => tile);
    const needsExitTime = removed.some(old => paths.some(path => previewMotionsOverlap(stationary(old.rect), path)));
    const exitTiming = needsExitTime ? quickExit : fade;
    const travelDelay = needsExitTime ? exitTiming.duration : 0;

    for (const old of removed) {
      if (old.opacity <= 0) continue;
      const ghost = old.node.cloneNode(true) as HTMLElement;
      ghost.removeAttribute('data-display-key');
      ghost.lastElementChild?.remove();
      Object.assign(ghost.style, {
        left: `${old.rect.left}px`, top: `${old.rect.top}px`, width: `${old.rect.width}px`, height: `${old.rect.height}px`
      });
      exits.append(ghost);
      const exit = ghost.animate({ opacity: [old.opacity, 0] }, { ...exitTiming, fill: 'backwards' });
      exit.onfinish = () => ghost.remove();
      animations.current.push(exit);
    }

    for (const [key, tile] of after) {
      const oldKey = matches.get(key);
      const old = oldKey === undefined ? undefined : before.get(oldKey);
      if (old) {
        const path = { from: old.rect, to: tile.rect };
        const moved = hasMoved(path);
        if (moved && tile.rect.width > 0 && tile.rect.height > 0) {
          const [shape, label] = animateGeometry(tile.node, path, { ...travel, delay: travelDelay, fill: 'backwards' });
          tile.motion = { ...path, animation: shape };
          animations.current.push(shape, label);
        }
        const startOpacity = old.opacity;
        if (startOpacity < 1) {
          const animation = tile.node.animate({ opacity: [startOpacity, 1] }, fade);
          tile.presence = { from: startOpacity, animation };
          animations.current.push(animation);
        }
        continue;
      }
      // Reveal an incoming tile during the move if there is enough time after its area clears.
      const clearance = Math.max(0, ...paths.map(path => previewOverlapEnd(stationary(tile.rect), path)));
      const entersExit = removed.some(old => previewMotionsOverlap(stationary(tile.rect), stationary(old.rect)));
      if (clearance > .65 && tile.rect.width > 0 && tile.rect.height > 0) {
        const blocked = [...after].filter(([otherKey]) => otherKey !== key && !matches.has(otherKey)).map(([, other]) => stationary(other.rect));
        if (travelDelay < exitTiming.duration) blocked.push(...removed.map(old => stationary(old.rect)));
        const attached = attachPreviewTile(tile.rect, paths, blocked);
        if (attached) {
          const timing = { ...travel, delay: travelDelay, fill: 'backwards' } as const;
          const [shape, label] = animateGeometry(tile.node, attached, timing);
          const animation = tile.node.animate({ opacity: [0, 1] }, timing);
          tile.motion = { ...attached, animation: shape };
          tile.presence = { from: 0, animation };
          paths.push(attached);
          animations.current.push(shape, label, animation);
          continue;
        }
      }
      const revealDuringTravel = clearance > 0 && clearance <= .65 && (!entersExit || travelDelay >= exitTiming.duration);
      const delay = Math.max(clearance ? travelDelay + travel.duration : 0, entersExit ? exitTiming.duration : 0);
      const animation = revealDuringTravel
        ? tile.node.animate([{ opacity: 0 }, { opacity: 0, offset: clearance }, { opacity: 1 }], { ...travel, delay: travelDelay, fill: 'backwards' })
        : tile.node.animate({ opacity: [0, 1] }, { ...fade, delay, fill: 'backwards' });
      tile.presence = { from: 0, startOffset: revealDuringTravel ? clearance : 0, animation };
      animations.current.push(animation);
    }
  }, [tiles]);

  useLayoutEffect(() => {
    const appeared = hasDisplays && !wasVisible.current;
    wasVisible.current = hasDisplays;
    const stage = stageRef.current;
    if (!appeared || !stage || window.matchMedia(reducedMotionQuery).matches) return;
    reveal.current = stage.animate({ opacity: [.82, 1] }, motionTiming(getComputedStyle(stage), '--motion-normal'));
  }, [hasDisplays]);

  const aspectRatio = bounds.width / bounds.height;
  return <figure className="dashboard-display-preview">
    <figcaption>{t('profile.topologyPreview')}</figcaption>
    <div className="dashboard-display-map">
      <div className="dashboard-display-stage" ref={stageRef}>
        <div className="dashboard-display-exits" ref={exitsRef} aria-hidden="true" />
        {hasDisplays ? <div className="dashboard-display-canvas" style={{ aspectRatio, maxWidth: `calc(var(--dashboard-preview-canvas-height, 128px) * ${aspectRatio})` }}>
          {tiles.map(({ display, key, rect }, index) => {
            const number = index + 1;
            const name = display.identity.friendlyName || t('profile.displayUnknown');
            const refresh = refreshLabel(display, topology, t);
            const resolution = `${display.width} × ${display.height}`;
            const primary = display.isPrimary ? t('profile.topologyPrimary') : undefined;
            const description = [`#${number} ${name}`, resolution, refresh, primary].filter(Boolean);
            return <span key={key} data-display-key={key} className="dashboard-display-tile" role="img"
              title={description.join('\n')} aria-label={description.join(', ')} style={{
                left: `${100 * (rect.left - bounds.minX) / bounds.width}%`,
                top: `${100 * (rect.top - bounds.minY) / bounds.height}%`,
                width: `${100 * rect.width / bounds.width}%`,
                height: `${100 * rect.height / bounds.height}%`
              }}>
              <span className={`dashboard-display-shape${display.isPrimary ? ' is-primary' : ''}`} />
              <span className="dashboard-display-labels"><DisplayTileLabels number={number} name={name} resolution={resolution} refresh={refresh} primary={primary} /></span>
            </span>;
          })}
        </div> : <p className="dashboard-display-empty">{t('dashboard.consoleDisplayMissing')}</p>}
      </div>
    </div>
  </figure>;
}
