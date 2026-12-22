import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { setCheckIn } from '../data/repo';
import { rescheduleReminders } from '../notifications/reminders';
import { gameOf, type GameInfo } from '../games/games';
import type { Goal } from '../data/schema';
import { addDays, isoDate, type HabitProgress } from '../goals/habit';
import { colors, s } from '../ui/theme';

/** Yes / No buttons for one day. Tapping the chosen answer again clears it. */
function Answer({ goalId, date, label, value, onChanged }: {
  goalId: string; date: string; label: string; value: boolean | undefined; onChanged: () => void;
}) {
  const db = useSQLiteContext();
  const set = async (v: boolean) => { await setCheckIn(db, goalId, date, value === v ? null : v); onChanged(); rescheduleReminders(db); };
  const btn = (v: boolean) => {
    const on = value === v;
    const tint = v ? colors.accent : colors.danger;
    return (
      <Pressable onPress={() => set(v)} accessibilityRole="button" accessibilityState={{ selected: on }}
        accessibilityLabel={`${label}: ${v ? 'yes' : 'no'}`}
        style={{
          borderWidth: 1, borderColor: on ? tint : colors.border, backgroundColor: on ? tint : 'transparent',
          borderRadius: 10, paddingVertical: 8, minWidth: 64, alignItems: 'center',
        }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: on ? '#fff' : colors.text }}>{v ? '✓ Yes' : '✗ No'}</Text>
      </Pressable>
    );
  };
  return (
    <View style={[s.row, { justifyContent: 'space-between' }]}>
      <Text style={s.muted}>{label}</Text>
      <View style={s.row}>{btn(true)}{btn(false)}</View>
    </View>
  );
}

/** Brain games answer themselves: finishing one counts, so there's a Play button instead of Yes / No. */
function GameCheckIn({ game, done, nextRound }: { game: GameInfo; done: boolean; nextRound: string | null }) {
  const router = useRouter();
  return (
    <View style={[s.row, { justifyContent: 'space-between' }]}>
      <Text style={[s.muted, { flex: 1 }]}>
        {done ? `${game.done}${nextRound ? ` Next round starts ${nextRound}.` : ''}` : game.counts}
      </Text>
      <Pressable onPress={() => router.navigate(game.route, { withAnchor: true })} accessibilityRole="button"
        style={[done ? s.buttonOutline : s.button, { paddingVertical: 8 }]}>
        <Text style={done ? s.buttonOutlineText : s.buttonText}>{done ? 'Play another' : 'Play'}</Text>
      </Pressable>
    </View>
  );
}

/**
 * Today's check-in for a running habit, plus yesterday if it was left unanswered (easy to forget in the evening).
 * For "every N days" habits, once the current block has a yes it says when the next one is due instead.
 */
export function HabitCheckIn({ goal, progress, onChanged }: { goal: Goal; progress: HabitProgress; onChanged: () => void }) {
  const today = isoDate(new Date());
  const yesterday = addDays(today, -1);
  const every = goal.everyDays ?? 1;
  const p = progress;
  if (today < p.startDate) return <Text style={s.muted}>Starts {p.startDate}</Text>;

  const game = gameOf(goal);
  if (game) {
    if (today > p.endDate) return null;
    const next = every > 1 && p.current && p.current.end < p.endDate ? addDays(p.current.end, 1) : null;
    return <GameCheckIn game={game} done={p.current?.status === 'hit'} nextRound={next} />;
  }

  const showYesterday = yesterday >= p.startDate && yesterday <= p.endDate && !p.answers.has(yesterday);
  const running = today <= p.endDate;
  const doneThisBlock = every > 1 && p.current?.status === 'hit' && p.answers.get(today) !== true;

  return (
    <View style={{ gap: 6 }}>
      {showYesterday && <Answer goalId={goal.id} date={yesterday} label="Yesterday" value={undefined} onChanged={onChanged} />}
      {running && (doneThisBlock ? (
        <Text style={s.muted}>
          Done for this round ✓{p.current!.end < p.endDate ? ` Next round starts ${addDays(p.current!.end, 1)}.` : ''}
        </Text>
      ) : (
        <Answer goalId={goal.id} date={today} label="Today" value={p.answers.get(today)} onChanged={onChanged} />
      ))}
    </View>
  );
}
