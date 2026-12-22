/**
 * App lock: Face ID, Touch ID or the phone's own passcode before the app shows anything. Off by default.
 * No account and no password of ours: the phone does the checking and only tells us yes or no.
 */
import type { SQLiteDatabase } from 'expo-sqlite';
import * as LocalAuth from 'expo-local-authentication';
import { getMeta, setMeta } from '../data/repo';

export interface LockSettings {
  enabled: boolean;
  /** Seconds away from the app before it locks again */
  after: number;
}

export const LOCK_AFTER = [
  { seconds: 0, label: 'Right away' },
  { seconds: 60, label: 'After 1 minute' },
  { seconds: 300, label: 'After 5 minutes' },
];

export async function getLockSettings(db: SQLiteDatabase): Promise<LockSettings> {
  const [enabled, after] = await Promise.all([getMeta(db, 'lock.enabled'), getMeta(db, 'lock.after')]);
  return { enabled: enabled === '1', after: after == null ? 60 : Number(after) };
}

const listeners = new Set<(s: LockSettings) => void>();
export function onLockSettingsChanged(fn: (s: LockSettings) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export async function setLockSettings(db: SQLiteDatabase, patch: Partial<LockSettings>): Promise<LockSettings> {
  if (patch.enabled != null) await setMeta(db, 'lock.enabled', patch.enabled ? '1' : '0');
  if (patch.after != null) await setMeta(db, 'lock.after', String(patch.after));
  const now = await getLockSettings(db);
  listeners.forEach((fn) => fn(now));
  return now;
}

/** Does the phone have a passcode (or more)? Without one there is nothing to check against. */
export async function phoneIsSecured(): Promise<boolean> {
  return (await LocalAuth.getEnrolledLevelAsync()) !== LocalAuth.SecurityLevel.NONE;
}

/** What the phone unlocks with, for texts */
export async function unlockName(): Promise<string> {
  const level = await LocalAuth.getEnrolledLevelAsync();
  if (level >= LocalAuth.SecurityLevel.BIOMETRIC_WEAK) {
    const types = await LocalAuth.supportedAuthenticationTypesAsync();
    if (types.includes(LocalAuth.AuthenticationType.FACIAL_RECOGNITION)) return 'Face ID';
    if (types.includes(LocalAuth.AuthenticationType.FINGERPRINT)) return 'Touch ID';
  }
  return 'your passcode';
}

/** Asks the phone who's there. Falls back to the passcode when a face or finger isn't recognised. */
export async function authenticate(promptMessage: string): Promise<boolean> {
  try {
    return (await LocalAuth.authenticateAsync({ promptMessage })).success;
  } catch {
    return false;
  }
}

/** Should it lock after being away? (pure) */
export const shouldLock = (s: LockSettings, leftAt: number | null, now: number) =>
  s.enabled && leftAt != null && (now - leftAt >= s.after * 1000 || now < leftAt);
