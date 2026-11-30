import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ControllerFamily } from '../../controllerDisplayMapper';
import { ProfileItemIcon, type ProfileItem } from '../../shared/ui/ProfileItemIcon';
import { UiIcon, type UiIconName } from '../../shared/ui/UiPrimitives';
import type { Profile, ProfileBehaviour } from '../profiles/profileModel';
import type { SettingsStepId } from '../setup/setupFlow';
import { formatControllerShortcutButtons } from '../shortcuts/controllers';

const desktopActions = [
  ['closeVisibleWindows', 'behaviour.closeVisibleWindows', 'windowClose'],
  ['minimizeRemainingWindows', 'behaviour.minimizeRemainingWindows', 'windowMinimize'],
  ['hideTaskbar', 'behaviour.hideTaskbar', 'taskbar'],
  ['hideDesktopIcons', 'behaviour.hideDesktopIcons', 'desktopOff'],
  ['hideCursor', 'behaviour.hideCursor', 'cursorOff'],
  ['moveCursorToCorner', 'behaviour.moveCursorToCorner', 'cursor']
] as const satisfies ReadonlyArray<readonly [keyof ProfileBehaviour, string, UiIconName]>;

const tooltipItemLimit = 5;

type Detail = { label: string; icon?: ReactNode };

export function DashboardProfileSettings({ profile, items, itemIcons, disabled, editSettings }: {
  profile: Profile;
  items: ProfileItem[];
  itemIcons: ReadonlyMap<string, string>;
  disabled: boolean;
  editSettings: (step: SettingsStepId) => void;
}) {
  const { t, i18n } = useTranslation();
  const rateFormat = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 });
  const actions = desktopActions.filter(([key]) => profile.behaviour[key]);
  const actionDetails = actions.slice(0, tooltipItemLimit).map(([, label, icon]) => ({
    label: t(label), icon: <UiIcon name={icon} size={14} />
  }));

  const keyboardShortcut = profile.hotkeys.enterProfile.trim();
  const controller = profile.controllerShortcut;
  const controllerShortcut = controller ? formatControllerShortcutButtons(controller.buttons, ControllerFamily.Generic) : '';
  const shortcutDetails: Detail[] = [];
  if (keyboardShortcut) shortcutDetails.push({ label: keyboardShortcut, icon: <UiIcon name="keyboard" size={14} /> });
  if (controller && controllerShortcut) shortcutDetails.push({
    label: t('dashboard.contextControllerShortcut', {
      buttons: controllerShortcut,
      seconds: rateFormat.format(controller.holdDurationMs / 1000)
    }),
    icon: <UiIcon name="controller" size={14} />
  });
  const noShortcut = t('app.missingHotkey');
  const noApplications = t('dashboard.contextNoItems');

  return <div className="dashboard-profile-settings">
    <DashboardSettingButton icon="display" label={t('dashboard.summaryScreen')} disabled={disabled}
      onClick={() => editSettings('gaming-display')} />
    <DashboardSettingButton icon="launcher" label={t('dashboard.summaryLauncher')} disabled={disabled}
      details={items.length ? items.slice(0, tooltipItemLimit).map(item => ({
        label: item.name,
        icon: <ProfileItemIcon item={item} icons={itemIcons} size={14} />
      })) : [{ label: noApplications }]}
      remaining={Math.max(0, items.length - tooltipItemLimit)}
      onClick={() => editSettings('launcher')} />
    <DashboardSettingButton icon="settings" label={t('dashboard.summaryBehaviour')} disabled={disabled}
      details={actionDetails.length ? actionDetails : [{ label: t('dashboard.contextNoDesktopActions') }]}
      remaining={Math.max(0, actions.length - tooltipItemLimit)}
      onClick={() => editSettings('profile-behaviour')} />
    <DashboardSettingButton icon="keyboard" label={t('dashboard.summaryShortcuts')} disabled={disabled}
      details={shortcutDetails.length ? shortcutDetails : [{ label: noShortcut }]}
      onClick={() => editSettings('controller')} />
  </div>;
}

function DashboardSettingButton({ icon, label, details, remaining = 0, disabled, onClick }: {
  icon: UiIconName;
  label: string;
  details?: Detail[];
  remaining?: number;
  disabled: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  const tooltipId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const [tooltipOpen, setTooltipOpen] = useState(false);

  useLayoutEffect(() => () => window.clearTimeout(hoverTimer.current), []);
  useEffect(() => {
    if (!tooltipOpen) return;
    const button = buttonRef.current;
    const tooltip = tooltipRef.current;
    if (!button || !tooltip) return;
    const update = (event: Event) => {
      if (event.target !== tooltip && tooltip.matches(':popover-open')) positionTooltip(button, tooltip);
    };
    window.addEventListener('scroll', update, { capture: true, passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [tooltipOpen]);

  function showTooltip() {
    const button = buttonRef.current;
    const tooltip = tooltipRef.current;
    if (!button || !tooltip || tooltip.matches(':popover-open')) return;
    tooltip.showPopover();
    tooltip.scrollTop = 0;
    positionTooltip(button, tooltip);
  }

  function hideTooltip() {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = undefined;
    const tooltip = tooltipRef.current;
    if (tooltip?.matches(':popover-open')) tooltip.hidePopover();
  }

  function scrollTooltip(event: KeyboardEvent<HTMLButtonElement>) {
    const tooltip = tooltipRef.current;
    if (!tooltip?.matches(':popover-open') || tooltip.scrollHeight <= tooltip.clientHeight) return;
    switch (event.key) {
      case 'ArrowUp': tooltip.scrollBy(0, -24); break;
      case 'ArrowDown': tooltip.scrollBy(0, 24); break;
      case 'PageUp': tooltip.scrollBy(0, -tooltip.clientHeight); break;
      case 'PageDown': tooltip.scrollBy(0, tooltip.clientHeight); break;
      default: return;
    }
    event.preventDefault();
  }

  return <div className="dashboard-setting"
    onPointerMove={details ? event => {
      // A layout change can put the button under a stationary pointer.
      if (event.pointerType !== 'touch' && (event.movementX || event.movementY) && hoverTimer.current === undefined) {
        hoverTimer.current = window.setTimeout(showTooltip, 600);
      }
    } : undefined}
    onPointerLeave={details ? hideTooltip : undefined}>
    <button ref={buttonRef} type="button" disabled={disabled} aria-describedby={details ? tooltipId : undefined}
      onPointerDown={hideTooltip}
      onFocus={event => {
        if (event.currentTarget.matches(':focus-visible')) showTooltip();
      }}
      onBlur={hideTooltip}
      onKeyDown={scrollTooltip}
      onClick={() => {
        hideTooltip();
        onClick();
      }}>
      <UiIcon name={icon} size={18} />
      <span className="dashboard-setting-label">{label}</span>
    </button>
    {details ? <div ref={tooltipRef} id={tooltipId} role="tooltip" popover="auto" tabIndex={-1} className="dashboard-setting-tooltip"
      onToggle={event => setTooltipOpen(event.newState === 'open')}>
      <p className="dashboard-setting-tooltip-heading">{label}</p>
      <ul>{details.map(({ label: detail, icon }, index) => <li key={index} className="dashboard-setting-tooltip-item">
        {icon}<span>{detail}</span>
      </li>)}</ul>
      {remaining > 0 ? <p className="dashboard-setting-tooltip-overflow">{t('dashboard.contextMoreInEditor', { count: remaining })}</p> : null}
    </div> : null}
  </div>;
}

function positionTooltip(button: HTMLElement, tooltip: HTMLElement) {
  const gutter = 8;
  const gap = 4;
  const { clientWidth, clientHeight } = document.documentElement;
  const anchor = button.getBoundingClientRect();
  const settings = button.closest('.dashboard-profile-settings');
  const panel = button.closest('.dashboard-profile-detail');
  if (!settings || !panel || anchor.bottom <= 0 || anchor.top >= clientHeight) {
    tooltip.hidePopover();
    return;
  }

  const left = Math.max(gutter, anchor.left);
  tooltip.style.setProperty('--dashboard-tooltip-available-width', `${Math.max(0, clientWidth - left - gutter)}px`);
  const group = settings.getBoundingClientRect();
  const aboveEnd = Math.min(group.top - gap, clientHeight - gutter);
  const belowStart = Math.max(group.bottom + gap, gutter);
  const right = left + tooltip.getBoundingClientRect().width;
  let aboveStart = gutter;
  let belowEnd = clientHeight - gutter;
  for (const control of panel.querySelectorAll('button')) {
    if (settings.contains(control)) continue;
    const rect = control.getBoundingClientRect();
    if (rect.left >= right || rect.right <= left) continue;
    if (rect.bottom <= group.top) aboveStart = Math.max(aboveStart, rect.bottom + gap);
    if (rect.top >= group.bottom) belowEnd = Math.min(belowEnd, rect.top - gap);
  }
  const above = aboveEnd - aboveStart;
  const below = belowEnd - belowStart;
  const available = Math.max(above, below);
  if (available <= 0) {
    tooltip.hidePopover();
    return;
  }
  tooltip.style.setProperty('--dashboard-tooltip-available-height', `${available}px`);
  const tooltipHeight = tooltip.getBoundingClientRect().height;
  const placeAbove = tooltipHeight <= above || above >= below;
  if (tooltipHeight > available) {
    tooltip.hidePopover();
    return;
  }
  tooltip.style.top = `${placeAbove ? aboveEnd - tooltipHeight : belowStart}px`;
  tooltip.style.left = `${left}px`;
}
