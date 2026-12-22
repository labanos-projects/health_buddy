import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import Ionicons from '@expo/vector-icons/Ionicons';
import { deletePlay, listCheckIns, listGoals, listPlays, upsertPlay } from '../../data/repo';
import { completePlay, isGameGoal, openSudoku, startSudoku, SUDOKU, type SudokuPlay } from '../../games/plays';
import {
  bit, clashes, hint, isSolved, levelLabel, parseGrid, PEERS, setCell, toggleNote, type Hint, type SudokuLevel, type SudokuState,
} from '../../games/sudoku';
import { habitProgress } from '../../goals/habit';
import { rescheduleReminders } from '../../notifications/reminders';
import { clock } from '../../ui/format';
import { colors, s } from '../../ui/theme';

type IconName = keyof typeof Ionicons.glyphMap;
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const LINE = '#7F8A84';
const FILL = { selected: '#A9D3BC', same: '#D3E8DC', peer: '#EFF5F1', clash: '#F7DDD8', plain: colors.card };

const Cell = memo(function Cell({ i, size, value, given, notes, fill, clash, onSelect }: {
  i: number; size: number; value: number; given: boolean; notes: number; fill: string; clash: boolean; onSelect: (i: number) => void;
}) {
  const row = Math.floor(i / 9);
  const col = i % 9;
  const noted = DIGITS.filter((d) => notes & bit(d));
  return (
    <Pressable onPress={() => onSelect(i)} accessibilityRole="button"
      accessibilityLabel={`Row ${row + 1}, column ${col + 1}: ` + (value
        ? `${value}${given ? ', clue' : ''}${clash ? ', clashes' : ''}`
        : noted.length ? `notes ${noted.join(' ')}` : 'empty')}
      style={{
        width: size, height: size, alignItems: 'center', justifyContent: 'center', backgroundColor: fill,
        borderColor: LINE,
        borderRightWidth: col === 8 ? 0 : col % 3 === 2 ? 2 : 0.5,
        borderBottomWidth: row === 8 ? 0 : row % 3 === 2 ? 2 : 0.5,
      }}>
      {value ? (
        <Text allowFontScaling={false} style={{
          fontSize: size * 0.58, fontWeight: given ? '700' : '500',
          color: clash ? colors.danger : given ? colors.text : colors.accent,
          textDecorationLine: clash ? 'underline' : 'none',
        }}>{value}</Text>
      ) : notes ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: size - 4 }}>
          {DIGITS.map((d) => (
            <Text key={d} allowFontScaling={false} style={{
              width: (size - 4) / 3, height: (size - 4) / 3, lineHeight: (size - 4) / 3, fontSize: size * 0.26,
              textAlign: 'center', color: colors.text,
            }}>{notes & bit(d) ? d : ''}</Text>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
});

function Tool({ icon, label, on, disabled, onPress }: {
  icon: IconName; label: string; on?: boolean; disabled?: boolean; onPress: () => void;
}) {
  const color = on ? '#fff' : colors.accent;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: on, disabled }}
      style={{
        flex: 1, alignItems: 'center', gap: 2, paddingVertical: 8, borderRadius: 10,
        backgroundColor: on ? colors.accent : 'transparent', opacity: disabled ? 0.35 : 1,
      }}>
      <Ionicons name={icon} size={22} color={color} />
      <Text style={{ fontSize: 13, color }}>{label}</Text>
    </Pressable>
  );
}

interface Result { best: boolean; goal: string | null }

export default function SudokuScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { level } = useLocalSearchParams<{ level?: string }>();
  const { width, height } = useWindowDimensions();

  // `game` is the latest version for timers and saving; `play` is what's drawn.
  const game = useRef<SudokuPlay | null>(null);
  const [play, setPlay] = useState<SudokuPlay | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [pencil, setPencil] = useState(false);
  const [undo, setUndo] = useState<SudokuState[]>([]);
  const [tip, setTip] = useState<Hint | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const show = useCallback((p: SudokuPlay) => {
    game.current = p;
    setPlay(p); setSelected(null); setPencil(false); setUndo([]); setTip(null); setResult(null);
  }, []);

  /** Every change is saved at once, so a puzzle is never lost. */
  const update = useCallback((patch: Partial<SudokuPlay>) => {
    if (!game.current) return;
    game.current = { ...game.current, ...patch, updatedAt: new Date().toISOString() };
    setPlay(game.current);
    if (!game.current.completedAt) upsertPlay(db, game.current);
  }, [db]);

  // Open the puzzle when the screen comes up, and run the clock only while it's in front.
  useFocusEffect(useCallback(() => {
    let gone = false;
    let last = Date.now();
    let front = true;
    const count = () => {
      const now = Date.now();
      const p = game.current;
      if (front && p && !p.completedAt) {
        game.current = { ...p, seconds: p.seconds + (now - last) / 1000 };
        setPlay(game.current);
      }
      last = now;
    };
    const save = () => { count(); if (game.current && !game.current.completedAt) upsertPlay(db, game.current); };

    openSudoku(db, level).then((p) => { if (!gone) { last = Date.now(); show(p); } });
    const timer = setInterval(count, 1000);
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') { last = Date.now(); front = true; } else if (front) { save(); front = false; }
    });
    return () => { gone = true; clearInterval(timer); sub.remove(); save(); game.current = null; };
  }, [db, level, show]));

  const select = useCallback((i: number) => { setSelected(i); setTip(null); }, []);

  async function finish(p: SudokuPlay) {
    const others = (await listPlays(db, SUDOKU)).filter((x) => x.completedAt && x.level === p.level && !x.hints);
    await completePlay(db, p);
    const goal = (await listGoals(db)).find((g) => g.status === 'active' && isGameGoal(g));
    const progress = goal ? habitProgress(goal, await listCheckIns(db, goal.id)) : null;
    setResult({
      best: !p.hints && others.length > 0 && others.every((x) => x.seconds > p.seconds),
      goal: progress?.current?.status === 'hit'
        ? `Counts for your goal ✓${progress.streak > 1 ? ` ${progress.streak} in a row.` : ''}` : null,
    });
    rescheduleReminders(db); // solved: no reminder tonight
  }

  function change(next: SudokuState) {
    const p = game.current;
    if (!p || p.completedAt || next === p.state) return;
    setUndo((u) => [...u, p.state]);
    setTip(null);
    if (isSolved(next)) {
      setSelected(null);
      update({ state: next, completedAt: new Date().toISOString() }); // stops the clock
      finish(game.current!);
    } else {
      update({ state: next });
    }
  }

  function press(d: number) {
    const st = game.current?.state;
    if (!st || selected == null) return;
    if (pencil) change(toggleNote(st, selected, d));
    else change(setCell(st, selected, Number(st.cells[selected]) === d ? 0 : d));
  }

  function onHint() {
    const p = game.current;
    if (!p) return;
    if (tip) { change(setCell(p.state, tip.cell, tip.digit)); return; }
    const h = hint(p.state);
    if (!h) return;
    setSelected(h.cell);
    setTip(h);
    update({ hints: p.hints + 1 });
  }

  function onUndo() {
    const before = undo[undo.length - 1];
    if (!before) return;
    setUndo(undo.slice(0, -1));
    setTip(null);
    update({ state: before });
  }

  function onSkip() {
    const p = game.current;
    if (!p) return;
    Alert.alert('Swap this puzzle?', 'You get a new one at the same level. This one is removed.', [
      { text: 'Keep playing', style: 'cancel' },
      { text: 'New puzzle', onPress: async () => { await deletePlay(db, p.id); show(await startSudoku(db, p.level as SudokuLevel)); } },
    ]);
  }

  if (!play) {
    return <View style={[s.screen, { justifyContent: 'center' }]}><ActivityIndicator color={colors.accent} /></View>;
  }

  const st = play.state;
  const grid = parseGrid(st.cells);
  const clash = clashes(grid);
  const picked = selected != null ? grid[selected] : 0;
  const peers = new Set(selected != null ? PEERS[selected] : []);
  const size = Math.floor((Math.max(260, Math.min(width - 16, height - 335, 520)) - 4) / 9);
  const board = size * 9 + 4;
  const done = play.completedAt != null;
  const editable = !done && selected != null && st.puzzle[selected] === '0';
  const full = !grid.includes(0);

  const fillOf = (i: number) =>
    i === selected ? FILL.selected : clash.has(i) ? FILL.clash : picked && grid[i] === picked ? FILL.same
      : peers.has(i) ? FILL.peer : FILL.plain;

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ alignItems: 'center', paddingVertical: 8, gap: 10 }} alwaysBounceVertical={false}>
      <Stack.Screen options={{ title: `Sudoku · ${levelLabel(play.level)}` }} />
      <View style={[s.row, { width: board, justifyContent: 'space-between' }]}>
        <Text style={[s.muted, { fontVariant: ['tabular-nums'] }]}>{clock(play.seconds)}</Text>
        {!done && (
          <Pressable onPress={onSkip} hitSlop={10} accessibilityRole="button">
            <Text style={[s.muted, { color: colors.accent }]}>New puzzle</Text>
          </Pressable>
        )}
      </View>

      <View style={{ width: board, height: board, borderWidth: 2, borderColor: LINE, borderRadius: 4, overflow: 'hidden', flexDirection: 'row', flexWrap: 'wrap' }}>
        {grid.map((v, i) => (
          <Cell key={i} i={i} size={size} value={v} given={st.puzzle[i] !== '0'} notes={st.notes[i]}
            fill={fillOf(i)} clash={clash.has(i)} onSelect={select} />
        ))}
      </View>

      {done ? (
        <View style={[s.card, { width: board, marginTop: 6 }]}>
          <Text style={s.h2}>Solved in {clock(play.seconds)}</Text>
          {result?.best && <Text style={s.text}>Your fastest {levelLabel(play.level).toLowerCase()} one yet.</Text>}
          {result?.goal && <Text style={s.text}>{result.goal}</Text>}
          {play.hints > 0 && <Text style={s.muted}>{play.hints} {play.hints === 1 ? 'hint' : 'hints'} used</Text>}
          <Pressable style={s.button} onPress={() => router.dismissTo('/games')}><Text style={s.buttonText}>Done</Text></Pressable>
          <Pressable style={s.buttonOutline} onPress={async () => show(await startSudoku(db, play.level as SudokuLevel))}>
            <Text style={s.buttonOutlineText}>Play another</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={{ width: board, minHeight: 54, justifyContent: 'center' }} accessibilityLiveRegion="polite">
            <Text style={tip ? s.text : s.muted}>
              {tip ? `${tip.text} Tap ${tip.digit ? 'Fill in' : 'Clear it'} if you want it done for you.`
                : full ? "The grid is full, but something isn't right. Hint shows you where."
                : selected == null ? 'Tap a cell, then a number.' : ''}
            </Text>
          </View>
          <View style={[s.row, { width: board }]}>
            <Tool icon="arrow-undo-outline" label="Undo" disabled={!undo.length} onPress={onUndo} />
            <Tool icon="backspace-outline" label="Erase"
              disabled={!editable || (!picked && !st.notes[selected!])} onPress={() => change(setCell(st, selected!, 0))} />
            <Tool icon="pencil-outline" label="Notes" on={pencil} onPress={() => setPencil(!pencil)} />
            <Tool icon="bulb-outline" label={tip ? (tip.digit ? 'Fill in' : 'Clear it') : 'Hint'} onPress={onHint} />
          </View>
          <View style={{ width: board, flexDirection: 'row', gap: 4 }}>
            {DIGITS.map((d) => {
              const left = 9 - grid.filter((v) => v === d).length;
              return (
                <Pressable key={d} onPress={() => press(d)} disabled={!editable} accessibilityRole="button"
                  accessibilityLabel={`${pencil ? 'Note ' : ''}${d}, ${Math.max(0, left)} left`}
                  style={({ pressed }) => ({
                    flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10, borderWidth: 1,
                    borderColor: colors.border, backgroundColor: pressed ? FILL.same : colors.card, opacity: left <= 0 ? 0.35 : 1,
                  })}>
                  <Text allowFontScaling={false} style={{ fontSize: pencil ? 20 : 26, lineHeight: 30, fontWeight: '500', color: colors.accent }}>{d}</Text>
                  <Text allowFontScaling={false} style={{ fontSize: 12, color: colors.muted }}>{Math.max(0, left)}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </ScrollView>
  );
}
