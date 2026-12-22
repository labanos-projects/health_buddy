/** Beeps, voice and vibration during a workout. Mixes with the user's own music. Never throws: cues are a nice-to-have. */
import { useCallback, useEffect, useMemo } from 'react';
import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';

const quiet = (p: Promise<unknown> | void) => { Promise.resolve(p).catch(() => {}); };

export function useCues(sound: boolean) {
  const tickPlayer = useAudioPlayer(require('../../assets/tick.wav'));
  const changePlayer = useAudioPlayer(require('../../assets/change.wav'));
  const finishPlayer = useAudioPlayer(require('../../assets/finish.wav'));

  useEffect(() => {
    // Also with the ringer off: the user switches sound off on the workout screen instead.
    quiet(setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false }));
    return () => quiet(Speech.stop());
  }, []);
  useEffect(() => { if (!sound) quiet(Speech.stop()); }, [sound]);

  const play = useCallback((p: typeof tickPlayer) => {
    if (!sound) return;
    try { quiet(p.seekTo(0)); p.play(); } catch { /* no sound */ }
  }, [sound]);

  return useMemo(() => ({
    tick: () => play(tickPlayer),
    change: () => { play(changePlayer); quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)); },
    finish: () => { play(finishPlayer); quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)); },
    say: (text: string) => {
      if (!sound) return;
      try { quiet(Speech.stop()); Speech.speak(text, { language: 'en-US' }); } catch { /* no voice */ }
    },
  }), [play, tickPlayer, changePlayer, finishPlayer, sound]);
}
