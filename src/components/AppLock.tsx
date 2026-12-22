import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Keyboard, Pressable, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import Ionicons from '@expo/vector-icons/Ionicons';
import { authenticate, getLockSettings, onLockSettingsChanged, phoneIsSecured, shouldLock, type LockSettings } from '../lock/lock';
import { colors, s } from '../ui/theme';

/**
 * Covers the app while it's locked, and in the app switcher. The screens stay alive underneath, so a workout or a
 * puzzle is right where it was after unlocking.
 */
export function AppLock({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const settings = useRef<LockSettings | null>(null);
  // Covered until the settings are read, so nothing flashes by at the start.
  const [state, setState] = useState<'starting' | 'open' | 'locked'>('starting');
  const [away, setAway] = useState(false);
  const [asking, setAsking] = useState(false);
  const busy = useRef(false);
  const leftAt = useRef<number | null>(null);

  const unlock = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setAsking(true);
    try {
      // The passcode was removed from the phone (which itself takes the passcode): nothing left to check against.
      if (!(await phoneIsSecured()) || (await authenticate('Unlock Health Buddy'))) {
        leftAt.current = null;
        setState('open');
      }
    } catch {
      // Stays locked; the button tries again.
    } finally {
      busy.current = false;
      setAsking(false);
    }
  }, []);

  useEffect(() => {
    let gone = false;
    getLockSettings(db).then((v) => {
      if (gone) return;
      settings.current = v;
      setState(v.enabled ? 'locked' : 'open');
      if (v.enabled && AppState.currentState === 'active') unlock();
    }).catch(() => { if (!gone) setState('locked'); });
    const off = onLockSettingsChanged((v) => { settings.current = v; });
    return () => { gone = true; off(); };
  }, [db, unlock]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      const on = settings.current?.enabled ?? false;
      if (next === 'active') {
        setAway(false);
        if (busy.current) return; // back from the Face ID question itself
        if (settings.current && shouldLock(settings.current, leftAt.current, Date.now())) {
          Keyboard.dismiss();
          setState('locked');
          unlock();
        } else if (settings.current && leftAt.current != null) {
          // Came back in time, or a locked app that was put away: ask again.
          setState((v) => { if (v === 'locked') unlock(); return v; });
        }
        leftAt.current = null;
        return;
      }
      if (on) setAway(true);
      if (next === 'background' && !busy.current) leftAt.current = Date.now();
    });
    return () => sub.remove();
  }, [unlock]);

  const covered = state !== 'open' || away;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }} accessibilityElementsHidden={covered} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {covered && (
        <View accessibilityViewIsModal style={{
          position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 1000, elevation: 1000,
          backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32,
        }}>
          {state !== 'starting' && (
            <>
              <Ionicons name="lock-closed" size={40} color={colors.accent} />
              <Text style={{ fontSize: 22, fontWeight: '600', color: colors.text }}>Health Buddy</Text>
            </>
          )}
          {state === 'locked' && !away && !asking && (
            <Pressable style={[s.button, { minWidth: 160 }]} onPress={unlock} accessibilityRole="button">
              <Text style={s.buttonText}>Unlock</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}
