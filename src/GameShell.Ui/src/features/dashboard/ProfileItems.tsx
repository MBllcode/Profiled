import type { ProfileItem } from '../../shared/ui/ProfileItemIcon';
import type { Profile } from '../profiles/profileModel';

const launcherIcons = {
  'Playnite Fullscreen': '/assets/launchers/playnite.svg',
  'Steam Big Picture': '/assets/launchers/steam.svg',
  'Xbox App': '/assets/launchers/xbox.svg'
};

export function getProfileItems(profile: Profile): ProfileItem[] {
  const items: ProfileItem[] = (profile.applications ?? []).flatMap(application => {
    const location = application.executablePath.trim();
    if (!location) return [];
    const fileName = location.split(/[\\/]/).pop() || location;
    const isApplication = /\.exe$/i.test(fileName);
    return [{ name: isApplication ? fileName.slice(0, -4) : fileName, location, kind: isApplication ? 'application' : 'file' }];
  });
  if (profile.application !== 'None') {
    items.unshift({ name: profile.application, location: launcherIcons[profile.application], kind: 'launcher' });
  }
  return items;
}

