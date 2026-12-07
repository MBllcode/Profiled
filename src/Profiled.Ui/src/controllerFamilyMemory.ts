import { useSyncExternalStore } from 'react';
import { ControllerFamily, detectControllerFamily } from './controllerDisplayMapper.ts';

const storageKey = 'profiled.lastControllerFamily';
const families = new Set<string>(Object.values(ControllerFamily));
const listeners = new Set<() => void>();

function readStoredFamily(): ControllerFamily {
  try {
    const value = globalThis.localStorage?.getItem(storageKey);
    return value && families.has(value) ? value as ControllerFamily : ControllerFamily.Generic;
  } catch {
    return ControllerFamily.Generic;
  }
}

let lastFamily: ControllerFamily = readStoredFamily();

/** The family of the most recently connected controller; it survives disconnects and restarts. */
export function getLastControllerFamily(): ControllerFamily {
  return lastFamily;
}

/** Records the family of a connected controller. Unrecognised controllers switch the labels to generic names. */
export function rememberConnectedController(deviceName: string | null | undefined): void {
  if (!deviceName?.trim()) return;
  const family = detectControllerFamily(deviceName);
  if (family === lastFamily) return;
  lastFamily = family;
  try {
    globalThis.localStorage?.setItem(storageKey, family);
  } catch {
    // Labels still follow the controller for this session.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLastControllerFamily(): ControllerFamily {
  return useSyncExternalStore(subscribe, getLastControllerFamily, getLastControllerFamily);
}
