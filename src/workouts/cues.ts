/** Beeps, voice and vibration during a workout. Mixes with the user's own music. Never throws: cues are a nice-to-have. */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';

const quiet = (p: Promise<unknown> | void) => { Promise.resolve(p).catch(() => {}); };

/**
 * Without this, expo-audio switches off the app's audio session on iOS as soon as a beep has finished. The voice uses
 * the same session, so it was cut off mid-word right after every beep.
 */
const KEEP = { keepAudioSessionActive: true };
/** The voice waits for the beep to finish, so the two don't talk over each other. */
const AFTER_BEEP_MS = 350;

export function useCues(sound: boolean) {
  const tickPlayer = useAudioPlayer(require('../../assets/tick.wav'), KEEP);
  const changePlayer = useAudioPlayer(require('../../assets/change.wav'), KEEP);
  const finishPlayer = useAudioPlayer(require('../../assets/finish.wav'), KEEP);

  const waiting = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hush = useCallback(() => {
    if (waiting.current) clearTimeout(waiting.current);
    waiting.current = null;
    quiet(Speech.stop());
  }, []);

  useEffect(() => {
    // Also with the ringer off: the user switches sound off on the workout screen instead.
    quiet(setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false }));
    // The session closes by itself when the players go. (setIsAudioActiveAsync(false) would mute the next workout too.)
    return hush;
  }, [hush]);
  useEffect(() => { if (!sound) hush(); }, [sound, hush]);

  const play = useCallback((p: typeof tickPlayer) => {
    if (!sound) return;
    // Back to the start first: a player that has reached the end has nothing left to play.
    try { quiet(p.seekTo(0).then(() => p.play())); } catch { /* no sound */ }
  }, [sound]);

  return useMemo(() => ({
    tick: () => play(tickPlayer),
    change: () => { play(changePlayer); quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)); },
    finish: () => { play(finishPlayer); quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)); },
    /** `afterBeep`: when it goes with `change` or `finish` */
    say: (text: string, afterBeep = false) => {
      hush();
      if (!sound) return;
      const speak = () => { try { Speech.speak(text, { language: 'en-US' }); } catch { /* no voice */ } };
      if (afterBeep) waiting.current = setTimeout(speak, AFTER_BEEP_MS); else speak();
    },
  }), [play, hush, tickPlayer, changePlayer, finishPlayer, sound]);
}
