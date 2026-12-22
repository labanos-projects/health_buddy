/**
 * Check-in reminders for habit goals: LOCAL notifications only. The phone schedules them itself:
 * no server, no push token, nothing leaves the device. Same code on iOS and Android.
 *
 * Instead of one repeating notification, each of the next DAYS_AHEAD days gets its own, so that:
 * - days already answered get no reminder
 * - every-N-days habits are reminded only on the last day of a round that isn't done yet
 * - reminders stop when the habit ends, with one "finished, extend?" message the day after
 * Everything is rescheduled whenever the app opens or an answer / goal changes.
 *
 * Lock screen: neutral text by default ("Time for today's check-in"); habit names only if the user turns it on.
 * Yes / No buttons on the notification when exactly one habit is due; they open the app, which saves the answer.
 * A brain game that is the only thing due opens the puzzle instead: solving it is the answer.
 */
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getMeta, listCheckIns, listGoals, setCheckIn, setMeta } from '../data/repo';
import type { Goal } from '../data/schema';
import { gameInfo, gameOf, QUICK_LOOK, type GameInfo } from '../games/games';
import { addDays, habitProgress, isoDate, type HabitProgress } from '../goals/habit';
import { mondayOf } from '../goals/progress';

const DAYS_AHEAD = 14;
const CHANNEL = 'check-ins';
const CATEGORY = 'habit-check-in';
export const ACTION_YES = 'yes';
export const ACTION_NO = 'no';

export interface ReminderSettings {
  enabled: boolean;
  /** Minutes after midnight, default 20:30 */
  time: number;
  /** Show habit names on the lock screen (default: neutral text) */
  showNames: boolean;
  /** Monday morning: "Your week is ready" */
  weekly: boolean;
}

export const DEFAULT_TIME = 20 * 60 + 30;

export async function getReminderSettings(db: SQLiteDatabase): Promise<ReminderSettings> {
  const [enabled, time, names, weekly] = await Promise.all([
    getMeta(db, 'reminders.enabled'), getMeta(db, 'reminders.time'), getMeta(db, 'reminders.showNames'),
    getMeta(db, 'reminders.weekly'),
  ]);
  return { enabled: enabled !== '0', time: time ? Number(time) : DEFAULT_TIME, showNames: names === '1', weekly: weekly !== '0' };
}

export async function setReminderSettings(db: SQLiteDatabase, patch: Partial<ReminderSettings>) {
  if (patch.enabled != null) await setMeta(db, 'reminders.enabled', patch.enabled ? '1' : '0');
  if (patch.time != null) await setMeta(db, 'reminders.time', String(patch.time));
  if (patch.showNames != null) await setMeta(db, 'reminders.showNames', patch.showNames ? '1' : '0');
  if (patch.weekly != null) await setMeta(db, 'reminders.weekly', patch.weekly ? '1' : '0');
  await rescheduleReminders(db);
}

export const formatTime = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Lets open screens refresh when an answer was saved from a notification button. */
const listeners = new Set<() => void>();
export function onCheckInsChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

let configured = false;
/** Foreground behaviour, Android channel and the Yes/No category. Safe to call more than once. */
async function configure() {
  if (configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    // The app is open: the Check in card is right there, so don't show a banner on top of it.
    handleNotification: async () => ({
      shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Check-in reminders', importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: ACTION_YES, buttonTitle: '✓ Yes', options: { opensAppToForeground: true } },
    { identifier: ACTION_NO, buttonTitle: '✗ No', options: { opensAppToForeground: true } },
  ]);
}

/** Asks for permission if it hasn't been decided yet (called when the first habit is created). */
export async function ensurePermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

export async function permissionGranted(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

/** Habits that need a check-in on `date` (pure: easy to test). */
export function dueOn(date: string, habits: { goal: Goal; progress: HabitProgress }[]): Goal[] {
  return habits.filter(({ goal, progress: p }) => {
    if (date < p.startDate || date > p.endDate || p.answers.has(date)) return false;
    const block = p.blocks.find((b) => b.start <= date && date <= b.end);
    if (!block || block.status === 'hit' || block.status === 'missed') return false;
    // Every-N-days: only nudge on the last day of the round.
    return (goal.everyDays ?? 1) === 1 || date === block.end;
  }).map((h) => h.goal);
}

function at(date: string, minutes: number): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
}

/**
 * Quick Look: a nudge to do a short refresher about one and three years after a run of it. In the trial this kind of
 * training comes from, only people who also got refreshers at those times had fewer dementia diagnoses.
 */
const REFRESH_AFTER_DAYS = [335, 1065];

async function scheduleRefreshers(db: SQLiteDatabase, goals: Goal[], time: number) {
  const runs = goals.filter((g) => gameOf(g)?.key === QUICK_LOOK && g.status !== 'dropped');
  if (!runs.length) return;
  const today = isoDate(new Date());
  const all = await Promise.all(runs.map(async (g) => habitProgress(g, await listCheckIns(db, g.id))));
  if (all.some((p, i) => runs[i].status === 'active' && today <= p.endDate)) return; // in the middle of a run
  // Count from the first run that was mostly kept.
  const first = all.filter((p) => p.hits >= p.blocks.length / 2).map((p) => p.endDate).sort()[0];
  if (!first) return;
  for (const days of REFRESH_AFTER_DAYS) {
    const when = at(addDays(first, days), time);
    if (when.getTime() <= Date.now() + 60_000) continue;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Time for a refresher', body: 'A week or two of your brain game keeps the training fresh.',
        data: { kind: 'refresher', game: QUICK_LOOK },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL },
    });
  }
}

const WEEKLY_AT = 8 * 60;

/** The weekly check-in, the next two Mondays: it stops by itself when the app isn't used any more. */
async function scheduleWeekly() {
  for (const days of [0, 7, 14]) {
    const when = at(addDays(mondayOf(), days), WEEKLY_AT);
    if (when.getTime() <= Date.now() + 60_000) continue;
    await Notifications.scheduleNotificationAsync({
      content: { title: 'Your week is ready', body: 'See how last week went, and pick one thing for this one.', data: { kind: 'week' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL },
    });
  }
}

/** Cancels and re-plans all reminders. Quiet: never throws (reminders are a nice-to-have). */
export async function rescheduleReminders(db: SQLiteDatabase): Promise<void> {
  try {
    await configure();
    await Notifications.cancelAllScheduledNotificationsAsync();
    const settings = await getReminderSettings(db);
    if (!(await permissionGranted())) return;

    const goals = await listGoals(db);
    if (settings.weekly && goals.some((g) => g.status === 'active')) await scheduleWeekly();
    if (!settings.enabled) return;
    await scheduleRefreshers(db, goals, settings.time);

    const habits: { goal: Goal; progress: HabitProgress }[] = [];
    for (const g of goals) {
      if (g.status !== 'active' || g.metric !== 'habit') continue;
      habits.push({ goal: g, progress: habitProgress(g, await listCheckIns(db, g.id)) });
    }
    if (!habits.length) return;

    const now = Date.now();
    const today = isoDate(new Date());
    for (let i = 0; i < DAYS_AHEAD; i++) {
      const date = addDays(today, i);
      const when = at(date, settings.time);
      if (when.getTime() <= now + 60_000) continue;

      const due = dueOn(date, habits);
      if (due.length) {
        const single = due.length === 1 ? due[0] : null;
        const game = single ? gameOf(single)?.key ?? null : null;
        await Notifications.scheduleNotificationAsync({
          content: {
            title: game ? 'Time for your brain game' : "Time for today's check-in",
            body: settings.showNames
              ? due.map((g) => g.title).join(' · ')
              : game ? "Today's is waiting for you."
              : due.length === 1 ? 'One habit is waiting for your answer.' : `${due.length} habits are waiting for your answer.`,
            data: { kind: 'check-in', date, goalId: single?.id ?? null, game },
            ...(single && !game ? { categoryIdentifier: CATEGORY } : {}),
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL },
        });
      }

      // The day after a habit ends: offer to keep going.
      const ended = habits.filter(({ progress }) => addDays(progress.endDate, 1) === date);
      for (const { goal } of ended) {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: 'Challenge finished 🎉',
            body: settings.showNames ? `${goal.title}: see how it went, and extend it if you like.` : 'See how it went, and extend it if you like.',
            data: { kind: 'finished', goalId: goal.id },
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL },
        });
      }
    }
  } catch {
    // Not available (e.g. web) or denied: the in-app Check in card still works.
  }
}

/**
 * Handles a tap on a reminder. Yes / No buttons save the answer for that day.
 * Returns where to go: the Goals tab for "finished", the puzzle for a brain game, otherwise Overview.
 */
export async function handleResponse(db: SQLiteDatabase, r: Notifications.NotificationResponse): Promise<'/' | '/goals' | '/more/week' | GameInfo['route']> {
  const data = r.notification.request.content.data as { kind?: string; date?: string; goalId?: string | null; game?: string | null } | undefined;
  if (data?.kind === 'finished') return '/goals';
  if (data?.kind === 'week') return '/more/week';
  const game = gameInfo(data?.game);
  if (game) return game.route;
  if (data?.kind === 'check-in' && data.goalId && data.date &&
      (r.actionIdentifier === ACTION_YES || r.actionIdentifier === ACTION_NO)) {
    await setCheckIn(db, data.goalId, data.date, r.actionIdentifier === ACTION_YES);
    await rescheduleReminders(db);
    listeners.forEach((fn) => fn());
  }
  return '/';
}
