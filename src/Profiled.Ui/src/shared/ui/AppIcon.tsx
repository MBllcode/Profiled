import displays24 from '../../assets/icons/displays/displays-24.png';
import displays32 from '../../assets/icons/displays/displays-32.png';
import displays64 from '../../assets/icons/displays/displays-64.png';
import displays256 from '../../assets/icons/displays/displays-256.png';
import applications24 from '../../assets/icons/applications/applications-24.png';
import applications32 from '../../assets/icons/applications/applications-32.png';
import applications64 from '../../assets/icons/applications/applications-64.png';
import applications256 from '../../assets/icons/applications/applications-256.png';
import desktopChanges24 from '../../assets/icons/desktop-changes/desktop-changes-24.png';
import desktopChanges32 from '../../assets/icons/desktop-changes/desktop-changes-32.png';
import desktopChanges64 from '../../assets/icons/desktop-changes/desktop-changes-64.png';
import desktopChanges256 from '../../assets/icons/desktop-changes/desktop-changes-256.png';
import restore24 from '../../assets/icons/restore/restore-24.png';
import restore32 from '../../assets/icons/restore/restore-32.png';
import restore64 from '../../assets/icons/restore/restore-64.png';
import restore256 from '../../assets/icons/restore/restore-256.png';
import shortcuts24 from '../../assets/icons/shortcuts/shortcuts-24.png';
import shortcuts32 from '../../assets/icons/shortcuts/shortcuts-32.png';
import shortcuts64 from '../../assets/icons/shortcuts/shortcuts-64.png';
import shortcuts256 from '../../assets/icons/shortcuts/shortcuts-256.png';
import settings24 from '../../assets/icons/settings/settings-24.png';
import settings32 from '../../assets/icons/settings/settings-32.png';
import settings64 from '../../assets/icons/settings/settings-64.png';
import settings256 from '../../assets/icons/settings/settings-256.png';
import profiled32 from '../../assets/branding/profiled-32.png';
import profiled64 from '../../assets/branding/profiled-64.png';
import profiled128 from '../../assets/branding/profiled-128.png';
import profiled256 from '../../assets/branding/profiled-256.png';

/** The category icons of the Retro icon set, and the application icon. Simple line icons for actions stay in UiIcon. */
export type AppIconName = 'displays' | 'applications' | 'desktop-changes' | 'restore' | 'shortcuts' | 'settings' | 'profiled';

type Variant = readonly [width: number, url: string];

// One map from every category to its raster variants, smallest first. The browser picks the smallest variant that
// covers the rendered size at the current pixel density, so a 20 px tab icon never loads the 256 px artwork.
const iconSources: Record<AppIconName, readonly Variant[]> = {
  displays: [[24, displays24], [32, displays32], [64, displays64], [256, displays256]],
  applications: [[24, applications24], [32, applications32], [64, applications64], [256, applications256]],
  'desktop-changes': [[24, desktopChanges24], [32, desktopChanges32], [64, desktopChanges64], [256, desktopChanges256]],
  restore: [[24, restore24], [32, restore32], [64, restore64], [256, restore256]],
  shortcuts: [[24, shortcuts24], [32, shortcuts32], [64, shortcuts64], [256, shortcuts256]],
  settings: [[24, settings24], [32, settings32], [64, settings64], [256, settings256]],
  profiled: [[32, profiled32], [64, profiled64], [128, profiled128], [256, profiled256]]
};

/**
 * A raster icon from the Retro set at a fixed square size. The artwork carries its own frame and shading, so it is
 * shown as it is: no tint, filter or extra shadow. Decorative by default; pass a label when it is the only content.
 */
export function AppIcon({ name, size, label, className = '' }: { name: AppIconName; size: number; label?: string; className?: string }) {
  const variants = iconSources[name];
  const fallback = variants.find(([width]) => width >= size)?.[1] ?? variants[variants.length - 1][1];
  return <img className={`app-icon ${className}`.trim()} src={fallback}
    srcSet={variants.map(([width, url]) => `${url} ${width}w`).join(', ')} sizes={`${size}px`}
    width={size} height={size} alt={label ?? ''} aria-hidden={label ? undefined : true}
    draggable={false} decoding="async" />;
}
