import { memo, useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import Animated, { useAnimatedStyle, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import { upsertPlay } from '../../data/repo';
import { QUICK_LOOK } from '../../games/games';
import { completePlay, goalMessage, openQuickLook, type QuickLookPlay } from '../../games/plays';
import {
  answered, BREAK_SECONDS, DIRECTIONS, finished, MAX_TRIAL_SECONDS, newTrial, sceneLabel, SESSION_SECONDS, type Trial,
} from '../../games/quickLook';
import { rescheduleReminders } from '../../notifications/reminders';
import { Meter } from '../../components/Meter';
import { clock } from '../../ui/format';
import { colors, s } from '../../ui/theme';

/** rest: not started, paused or a break. flash: cross, picture, mask. Then the two questions and the answer. */
type Phase = 'rest' | 'flash' | 'moon' | 'star' | 'answer' | 'done';

const SKY = '#16241F';
const LIGHT = '#F4F1DE';
const MASK_MS = 300;
const ANSWER_MS = 800;
const ANSWER_WRONG_MS = 1500;
const EDGE = 40; // distance of the star from the middle, in % of the sky
const NAMES = ['top', 'top right', 'right', 'bottom right', 'bottom', 'bottom left', 'left', 'top left'];

const spot = (i: number, r: number, of = DIRECTIONS) => {
  const a = (i / of) * 2 * Math.PI;
  return { x: 50 + r * Math.sin(a), y: 50 - r * Math.cos(a) };
};
const EDGES = Array.from({ length: DIRECTIONS }, (_, i) => spot(i, EDGE));
const INNER = Array.from({ length: DIRECTIONS }, (_, i) => spot(i + 0.5, 26));

const STAR = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * 2 * Math.PI;
  const r = i % 2 ? 2.1 : 5;
  return `${i ? 'L' : 'M'}${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
}).join('') + 'Z';

/**
 * Crescents with the open side to the left or right, about 16 units high, centred on 0,0.
 * Two separate shapes on purpose: react-native-svg on iOS doesn't reset a removed `transform`, so a mirrored moon
 * stayed mirrored in the next trial and the player saw the wrong one. Don't change transforms on a mounted shape.
 */
const MOONS: Record<Trial['moon'], string> = {
  right: 'M5.9 -7 A8 8 0 1 0 5.9 7 A7.2 7.2 0 0 1 5.9 -7Z',
  left: 'M-5.9 -7 A8 8 0 1 1 -5.9 7 A7.2 7.2 0 0 0 -5.9 -7Z',
};
function Moon({ facing }: { facing: Trial['moon'] }) {
  return <Path d={MOONS[facing]} fill={LIGHT} />;
}

/** The picture that flashes. Drawn beforehand and only made visible, so the flash itself costs nothing. */
const Picture = memo(function Picture({ trial, scene, size }: { trial: Trial; scene: number; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <G x={50} y={50}><Moon facing={trial.moon} /></G>
      {EDGES.map((p, i) => i === trial.star
        ? <G key={i} x={p.x} y={p.y}><Path d={STAR} fill={LIGHT} /></G>
        : scene > 0 ? <Circle key={i} cx={p.x} cy={p.y} r={3.4} fill={LIGHT} /> : null)}
      {scene > 1 && INNER.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={3.4} fill={LIGHT} />)}
    </Svg>
  );
});

/** Covers every place something could have been, to wipe the after-image. */
const Mask = memo(function Mask({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {[{ x: 50, y: 50, r: 9 }, ...EDGES.map((p) => ({ ...p, r: 6 })), ...INNER.map((p) => ({ ...p, r: 5 }))].map((p, i) => (
        <G key={i} x={p.x} y={p.y}>
          {[0, 1, 2, 3, 4].map((k) => {
            const a = (k / 5) * Math.PI + i * 0.3;
            const dx = p.r * Math.cos(a);
            const dy = p.r * Math.sin(a);
            return <Line key={k} x1={-dx} y1={-dy} x2={dx} y2={dy} stroke="#8FA39A" strokeWidth={1.6} />;
          })}
        </G>
      ))}
    </Svg>
  );
});

const fill = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;

export default function QuickLookScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const size = Math.floor(Math.max(260, Math.min(width - 16, height - 330, 520)));

  const game = useRef<QuickLookPlay | null>(null);
  const [play, setPlay] = useState<QuickLookPlay | null>(null);
  const [phase, setPhase] = useState<Phase>('rest');
  const [trial, setTrial] = useState<Trial>(newTrial);
  const [moon, setMoon] = useState<Trial['moon'] | null>(null);
  const [star, setStar] = useState<number | null>(null);
  const [previousMs, setPreviousMs] = useState<number | null>(null);
  const [goal, setGoal] = useState<string | null>(null);
  const trialStart = useRef(0);
  const sinceBreak = useRef(0);
  const next = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---------- the flash: timed on the UI thread, frame by frame, so a busy app can't stretch it ----------
  const step = useSharedValue(0); // 0 off, 1 waiting to start, 2 cross, 3 picture, 4 mask
  const since = useSharedValue(0);
  const crossMs = useSharedValue(700);
  const showMs = useSharedValue(500);
  const flashed = useCallback(() => setPhase((p) => (p === 'flash' ? 'moon' : p)), []);

  useFrameCallback((f) => {
    'worklet';
    if (step.value === 0) return;
    const now = f.timestamp;
    // Switch on the frame closest to the wanted time.
    const half = (f.timeSincePreviousFrame ?? 16.7) / 2;
    const past = now - since.value + half;
    if (step.value === 1) { step.value = 2; since.value = now; }
    else if (step.value === 2 && past >= crossMs.value) { step.value = 3; since.value = now; }
    else if (step.value === 3 && past >= showMs.value) { step.value = 4; since.value = now; }
    else if (step.value === 4 && past >= MASK_MS) { step.value = 0; scheduleOnRN(flashed); }
  });
  const crossStyle = useAnimatedStyle(() => ({ opacity: step.value === 1 || step.value === 2 ? 1 : 0 }));
  const pictureStyle = useAnimatedStyle(() => ({ opacity: step.value === 3 ? 1 : 0 }));
  const maskStyle = useAnimatedStyle(() => ({ opacity: step.value === 4 ? 1 : 0 }));

  // ---------- the session ----------
  const stop = useCallback(() => {
    if (next.current) clearTimeout(next.current);
    next.current = null;
    step.value = 0;
  }, [step]);

  /** Stops where we are; a trial that was under way doesn't count. */
  const rest = useCallback(() => { stop(); setPhase((p) => (p === 'done' ? p : 'rest')); }, [stop]);

  useFocusEffect(useCallback(() => {
    let gone = false;
    openQuickLook(db).then((p) => {
      if (gone) return;
      game.current = p;
      setPlay(p); setPhase('rest'); setGoal(null);
    });
    const sub = AppState.addEventListener('change', (st) => { if (st !== 'active') rest(); });
    return () => { gone = true; sub.remove(); stop(); };
  }, [db, rest, stop]));

  function startTrial() {
    const p = game.current;
    if (!p) return;
    stop();
    setTrial(newTrial()); setMoon(null); setStar(null); setPhase('flash');
    trialStart.current = Date.now();
    crossMs.value = 600 + Math.random() * 400; // not quite predictable
    showMs.value = p.state.showMs;
    // Give the new picture a moment to be drawn (invisibly) before the clock starts.
    next.current = setTimeout(() => { step.value = 1; }, 60);
  }

  function begin() { sinceBreak.current = 0; startTrial(); }

  async function answerStar(i: number) {
    const p = game.current;
    if (!p || phase !== 'star' || !trialStart.current) return;
    const ok = moon === trial.moon && i === trial.star;
    const spent = Math.min(MAX_TRIAL_SECONDS, (Date.now() - trialStart.current + ANSWER_MS) / 1000);
    trialStart.current = 0; // a double tap can't answer twice
    sinceBreak.current += spent;
    const updated: QuickLookPlay = {
      ...p, state: answered(p.state, ok), seconds: p.seconds + spent, updatedAt: new Date().toISOString(),
    };
    game.current = updated;
    setPlay(updated);
    // The last answer ends the session at once, so leaving right after can't lose it.
    if (updated.seconds >= SESSION_SECONDS) { await finish(updated); return; }
    setStar(i);
    setPhase('answer');
    next.current = setTimeout(() => {
      if (sinceBreak.current >= BREAK_SECONDS) setPhase('rest');
      else startTrial();
    }, ok ? ANSWER_MS : ANSWER_WRONG_MS);
    await upsertPlay(db, updated);
  }

  async function finish(p: QuickLookPlay) {
    const end = { ...p, state: finished(p.state) };
    game.current = end;
    setPlay(end);
    setPhase('done');
    const before = await db.getFirstAsync<{ state: string }>(
      'SELECT state FROM game_plays WHERE game = ? AND level = ? AND completed_at IS NOT NULL ORDER BY completed_at DESC LIMIT 1',
      QUICK_LOOK, end.level,
    );
    setPreviousMs(before ? JSON.parse(before.state).resultMs : null);
    await completePlay(db, end);
    setGoal(await goalMessage(db, QUICK_LOOK));
    rescheduleReminders(db); // done: no reminder tonight
  }

  if (!play) {
    return <View style={[s.screen, { justifyContent: 'center' }]}><ActivityIndicator color={colors.accent} /></View>;
  }

  const px = (n: number) => (n / 100) * size;
  const left = Math.max(0, SESSION_SECONDS - play.seconds);
  const fresh = play.state.trials === 0;
  const moonOk = moon === trial.moon;
  const starOk = star === trial.star;
  const asking = phase === 'star' || phase === 'answer';

  if (phase === 'done') {
    const ms = play.state.resultMs!;
    return (
      <ScrollView style={s.screen} contentContainerStyle={s.content}>
        <View style={s.card}>
          <Text style={s.h2}>Session done</Text>
          <Text style={s.text}>
            {sceneLabel(play.level)}: you now catch it in about <Text style={{ fontWeight: '600' }}>{ms} ms</Text>.
            {previousMs != null && ` Last time: ${previousMs} ms.`}
          </Text>
          <Text style={s.text}>{play.state.right} of {play.state.trials} right. About 8 in 10 is the aim: it gets harder until then.</Text>
          {goal && <Text style={s.text}>{goal}</Text>}
          <Text style={s.muted}>Days vary with sleep and light, so look at the weeks. This is training, not a medical test.</Text>
          <Pressable style={s.button} onPress={() => router.dismissTo('/games')}><Text style={s.buttonText}>Done</Text></Pressable>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ alignItems: 'center', paddingVertical: 8, gap: 12 }} alwaysBounceVertical={false}>
      <View style={{ width: size, gap: 6 }}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={s.muted}>{sceneLabel(play.level)}</Text>
          <Text style={[s.muted, { fontVariant: ['tabular-nums'] }]}>{clock(left)} left</Text>
        </View>
        <Meter fraction={play.seconds / SESSION_SECONDS} />
      </View>

      <View style={{ width: size, height: size, borderRadius: 14, backgroundColor: SKY, overflow: 'hidden' }}>
        <Animated.View style={[fill, { alignItems: 'center', justifyContent: 'center' }, crossStyle]} pointerEvents="none">
          <Text allowFontScaling={false} style={{ color: LIGHT, fontSize: 32, lineHeight: 36 }}>+</Text>
        </Animated.View>
        <Animated.View style={[fill, pictureStyle]} pointerEvents="none">
          {/* New for every trial, so nothing from the last one can linger. */}
          <Picture key={`${play.state.trials}-${trial.moon}-${trial.star}`} trial={trial} scene={play.state.scene} size={size} />
        </Animated.View>
        <Animated.View style={[fill, maskStyle]} pointerEvents="none"><Mask size={size} /></Animated.View>

        {phase === 'rest' && (
          <View style={[fill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
            <Svg width={size} height={size} viewBox="0 0 100 100">
              <G x={50} y={50}><Moon facing="right" /></G>
              <G x={EDGES[1].x} y={EDGES[1].y}><Path d={STAR} fill={LIGHT} /></G>
            </Svg>
          </View>
        )}

        {asking && EDGES.map((p, i) => {
          const right = phase === 'answer' && i === trial.star;
          const wrong = phase === 'answer' && i === star && !starOk;
          return (
            <Pressable key={i} onPress={() => answerStar(i)} disabled={phase !== 'star'} accessibilityRole="button"
              accessibilityLabel={`Star at the ${NAMES[i]}`}
              style={({ pressed }) => ({
                position: 'absolute', width: px(18), height: px(18), left: px(p.x - 9), top: px(p.y - 9), borderRadius: px(9),
                borderWidth: right || wrong ? 3 : 1.5, borderColor: right ? '#7FD1A6' : wrong ? '#F0A493' : '#8FA39A',
                backgroundColor: pressed ? '#3A5148' : 'transparent', alignItems: 'center', justifyContent: 'center',
              })}>
              {right ? <Svg width={px(11)} height={px(11)} viewBox="-5.5 -5.5 11 11"><Path d={STAR} fill={LIGHT} /></Svg>
                : wrong ? <Text allowFontScaling={false} style={{ color: '#F0A493', fontSize: 20 }}>✗</Text> : null}
            </Pressable>
          );
        })}
        {phase === 'answer' && (
          <View style={[fill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
            <Svg width={px(18)} height={px(18)} viewBox="-9 -9 18 18"><Moon facing={trial.moon} /></Svg>
          </View>
        )}
      </View>

      <View style={{ width: size, minHeight: 150, gap: 10 }}>
        {phase === 'rest' && (
          <>
            <Text style={s.text}>
              {fresh
                ? 'Look at the cross in the middle. A moon and a star flash by. Then pick the moon you saw, and where the star was.' +
                  (play.state.scene > 0 ? ' The round planets are only there to distract you.' : '')
                : 'Rest your eyes for a moment. Carry on when you are ready, or come back later today.'}
            </Text>
            <Pressable style={s.button} onPress={begin}><Text style={s.buttonText}>{fresh ? 'Start' : 'Carry on'}</Text></Pressable>
          </>
        )}
        {phase === 'flash' && <Text style={[s.muted, { textAlign: 'center' }]}>Eyes on the middle</Text>}
        {phase === 'moon' && (
          <>
            <Text style={[s.text, { textAlign: 'center' }]}>Which moon was it?</Text>
            <View style={[s.row, { gap: 12 }]}>
              {(['left', 'right'] as const).map((m) => (
                <Pressable key={m} onPress={() => { setMoon(m); setPhase('star'); }} accessibilityRole="button"
                  accessibilityLabel={`Moon open to the ${m}`}
                  style={({ pressed }) => ({
                    flex: 1, height: 84, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: pressed ? '#3A5148' : SKY,
                  })}>
                  <Svg width={56} height={56} viewBox="-9 -9 18 18"><Moon facing={m} /></Svg>
                </Pressable>
              ))}
            </View>
          </>
        )}
        {phase === 'star' && <Text style={[s.text, { textAlign: 'center' }]}>Where was the star? Tap the circle.</Text>}
        {phase === 'answer' && (
          <Text style={[s.text, { textAlign: 'center', fontWeight: '600', color: moonOk && starOk ? colors.accent : colors.danger }]}>
            {moonOk && starOk ? '✓ Both right' : moonOk ? '✗ The star was elsewhere' : starOk ? '✗ It was the other moon' : '✗ Missed both'}
          </Text>
        )}
        {phase !== 'rest' && (
          <Pressable onPress={rest} hitSlop={10} accessibilityRole="button" style={{ alignSelf: 'center', marginTop: 'auto', padding: 6 }}>
            <Text style={[s.muted, { color: colors.accent }]}>Pause</Text>
          </Pressable>
        )}
      </View>
    </ScrollView>
  );
}
