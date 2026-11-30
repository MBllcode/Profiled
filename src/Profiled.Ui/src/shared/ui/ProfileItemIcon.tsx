import { useEffect, useRef, useState } from 'react';
import { sendBridgeCommand } from '../../bridge/webViewBridge';
import { UiIcon } from './UiPrimitives';

export type ProfileItem = { name: string; location: string; kind: 'application' | 'file' | 'launcher' };

export function useProfileItemIcons(paths: string[], command: 'getProfileItemIcons' | 'getProfilePickerIcons') {
  const requested = useRef(new Set<string>());
  const [icons, setIcons] = useState(new Map<string, string>());

  useEffect(() => {
    const pending = paths.filter(path => !requested.current.has(path));
    pending.forEach(path => requested.current.add(path));

    async function loadIcons() {
      const batchSize = 24;
      for (let index = 0; index < pending.length; index += batchSize) {
        const batch = pending.slice(index, index + batchSize);
        try {
          const result = await sendBridgeCommand<Record<string, string>>(command, batch);
          if (Object.keys(result).length > 0) {
            setIcons(current => new Map([...current, ...Object.entries(result)]));
          }
        } catch {
          batch.forEach(path => requested.current.delete(path));
        }
      }
    }

    if (pending.length > 0) void loadIcons();
  }, [command, paths]);

  return icons;
}

export function ProfileItemIcon({ item, icons, size = 18 }: {
  item: Pick<ProfileItem, 'location' | 'kind'>;
  icons: ReadonlyMap<string, string>;
  size?: number;
}) {
  const source = item.kind === 'launcher' ? item.location : icons.get(item.location);
  const [failedSource, setFailedSource] = useState<string>();
  return source && failedSource !== source
    ? <img alt="" className="profile-item-icon" width={size} height={size} src={source} draggable={false} onError={() => setFailedSource(source)} />
    : <UiIcon className="profile-item-icon" name={item.kind === 'file' ? 'file' : 'launcher'} size={size} />;
}
