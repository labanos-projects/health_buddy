import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Meter } from '../../components/Meter';
import { saveWeeklyReview, setGoalTarget } from '../../data/repo';
import { mondayOf } from '../../goals/progress';
import { appleHealthAvailable, getLastSync, syncAppleHealth } from '../../health/appleHealth';
import { ensurePermission, rescheduleReminders } from '../../notifications/reminders';
import { reviewWeek, type WeekReview } from '../../week/gather';
import { comparedToUsual, show, type Line } from '../../week/review';
import { weekLabel } from '../../ui/format';
import { colors, s } from '../../ui/theme';

function LineRow({ l }: { l: Line }) {
  const usual = comparedToUsual(l);
  const few = l.hit == null && l.target != null;
  const enoughDays = l.metric === 'pulse' || l.metric === 'activity' || l.metric === 'habit' || l.days >= 4;
  return (
    <View style={{ gap: 4 }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Text style={[s.text, { flex: 1 }]} numberOfLines={1}>{l.label}</Text>
        <Text style={[s.text, { fontWeight: '600', fontVariant: ['tabular-nums'] }]}>
          {show(l, l.value)}
          {l.target != null && <Text style={{ fontWeight: '400' }}> of {show(l, l.target)}</Text>}
          {l.hit != null && <Text style={{ color: l.hit ? colors.accent : colors.muted }}>{l.hit ? '  ✓' : '  –'}</Text>}
        </Text>
      </View>
      {l.target != null && <Meter fraction={l.value / l.target} />}
      {!enoughDays ? <Text style={s.muted}>Only {l.days} {l.days === 1 ? 'day' : 'days'} of data</Text>
        : few ? <Text style={s.muted}>New goal: it counts from this week</Text>
        : usual ? <Text style={s.muted}>{usual.charAt(0).toUpperCase() + usual.slice(1)}</Text> : null}
    </View>
  );
}

export default function WeekScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [r, setR] = useState<WeekReview | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    let gone = false;
    (async () => {
      // Opened from the Monday reminder: Sunday isn't in yet, so fetch it first.
      try {
        const last = appleHealthAvailable() ? await getLastSync(db) : null;
        if (last && new Date(last) < new Date(`${mondayOf()}T00:00:00`)) await syncAppleHealth(db);
      } catch {
        // Then with what's here.
      }
      const next = await reviewWeek(db);
      if (!gone) setR(next);
    })();
    return () => { gone = true; };
  }, [db]));

  if (!r) {
    return (
      <View style={[s.screen, { alignItems: 'center', justifyContent: 'center', gap: 12 }]}>
        <ActivityIndicator color={colors.accent} />
        <Text style={s.muted}>Looking at your week</Text>
      </View>
    );
  }

  const g = r.suggestion;
  async function decide(accepted: boolean) {
    if (!r || busy) return;
    setBusy(true);
    try {
      await saveWeeklyReview(db, { week: r.week, focus: g.focus, focusKey: g.key, accepted });
      if (accepted && g.newTarget != null) await setGoalTarget(db, g.key, g.newTarget);
      await ensurePermission(); // for next Monday's nudge; iOS asks only once
      rescheduleReminders(db);
      if (router.canDismiss()) router.dismissAll(); // so More opens on its list next time
      if (accepted && g.kind === 'start') router.navigate('/goals'); else router.navigate('/');
    } finally {
      setBusy(false);
    }
  }

  const accept = { tip: "I'll do that", lower: 'Change the goal', raise: 'Step it up', keep: 'Good', start: 'Set a goal' }[g.kind];
  const skip = { tip: 'Not this week', lower: 'Keep it as it is', raise: 'Stay where I am', keep: null, start: 'Later' }[g.kind];
  const then = r.last?.line;

  return (
    <ScrollView style={s.screen} contentContainerStyle={s.content}>
      <Text style={{ fontSize: 22, fontWeight: '600', color: colors.text }}>{weekLabel(r.week, r.end)}</Text>

      {r.good && (
        <View style={s.card}>
          <Text style={s.h2}>Went well</Text>
          <Text style={s.text}>{r.good}</Text>
        </View>
      )}

      {r.last && (
        <View style={s.card}>
          <Text style={s.h2}>You took on</Text>
          <Text style={s.text}>{r.last.focus}</Text>
          {then && (
            <Text style={s.muted}>
              {then.label}: {show(then, then.value)}{then.before != null ? `, the week before ${show(then, then.before)}` : ''}
            </Text>
          )}
        </View>
      )}

      <View style={[s.card, { gap: 14 }]}>
        <Text style={s.h2}>The week</Text>
        {r.lines.length ? r.lines.map((l) => <LineRow key={l.key} l={l} />)
          : <Text style={s.muted}>No data for this week. Sync Apple Health, or set a goal, and it shows here next Monday.</Text>}
      </View>

      <View style={s.card}>
        <Text style={s.h2}>This week</Text>
        {r.saved ? (
          <Text style={s.text}>{r.saved.accepted ? r.saved.focus : 'No extra focus this week.'}</Text>
        ) : (
          <>
            <Text style={[s.text, { fontWeight: '600' }]}>{g.focus}</Text>
            <Text style={s.text}>{g.why}</Text>
            <Pressable style={[s.button, busy && { opacity: 0.6 }]} disabled={busy} onPress={() => decide(true)}>
              <Text style={s.buttonText}>{accept}</Text>
            </Pressable>
            {skip && (
              <Pressable style={[s.buttonOutline, busy && { opacity: 0.6 }]} disabled={busy} onPress={() => decide(false)}>
                <Text style={s.buttonOutlineText}>{skip}</Text>
              </Pressable>
            )}
          </>
        )}
      </View>
      <Text style={s.muted}>"Usual" is your own average over the 8 weeks before. All worked out on this phone.</Text>
    </ScrollView>
  );
}
