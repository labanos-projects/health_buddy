/**
 * The weekly check-in: how last week went, one thing that went well and one suggestion for this week.
 * All rules, no AI, nothing leaves the phone. Pure functions; the numbers come from gather.ts.
 *
 * How it judges:
 * - "usual" is the average of the 8 weeks before, so people are compared with themselves
 * - a week with too few days of data, or before the goal existed, is shown but not judged
 * - the suggestion is about the goal that was furthest off. Missed four weeks running, the goal itself is probably too
 *   high, so it offers a lower one. Everything reached four weeks running: a small step up, or keep it as it is
 */
import type { GoalMetric } from '../data/schema';
import { formatGoalValue } from '../goals/progress';

export type LineMetric = 'sleep' | 'steps' | 'pulse' | 'activity' | 'habit';

export interface Line {
  /** Goal id, or "sleep" / "steps" / "pulse" when there is no goal for it */
  key: string;
  metric: LineMetric;
  label: string;
  /** The reviewed week. Habits: rounds kept */
  value: number;
  /** Habits: rounds in the week */
  target: number | null;
  usual: number | null;
  /** The week before the reviewed one */
  before: number | null;
  /** null = shown, not judged */
  hit: boolean | null;
  /** Days with data */
  days: number;
  /** Values of the last four weeks including this one, oldest first; only weeks with today's target */
  recent: number[];
  /** Activity goals: the type. Game habits: true */
  activityType?: string | null;
  isGame?: boolean;
  /** It ended with this week, so there's nothing to suggest for the next */
  over?: boolean;
}

export interface Suggestion {
  /** Line it is about, or "none" */
  key: string;
  kind: 'tip' | 'lower' | 'raise' | 'keep' | 'start';
  /** Short, for Overview: what to do this week */
  focus: string;
  /** Why, in a sentence or two */
  why: string;
  /** For lower / raise */
  newTarget?: number;
}

const round = (v: number, to: number) => Math.round(v / to) * to;
const minutes = (m: number) => {
  const r = Math.round(m);
  return r < 60 ? `${r} min` : r % 60 ? `${Math.floor(r / 60)} h ${r % 60} min` : `${r / 60} h`;
};
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export function show(l: Line, v: number): string {
  if (l.metric === 'habit') return String(v);
  if (l.metric === 'activity') return days(Math.round(v));
  if (l.metric === 'steps') return Math.round(v).toLocaleString('en-US');
  return formatGoalValue(l.metric as GoalMetric, v);
}

/** "0:25 more than usual"-style comparison; null when there's no usual or it's about the same. */
export function comparedToUsual(l: Line): string | null {
  if (l.usual == null) return null;
  const d = l.value - l.usual;
  const size = Math.abs(d);
  const small = { sleep: 5, steps: Math.max(250, l.usual * 0.03), pulse: 10, activity: 0.75, habit: Infinity }[l.metric];
  if (size < small) return 'about as usual';
  const word = d > 0 ? 'more' : 'less';
  if (l.metric === 'steps') return `${round(size, 50).toLocaleString('en-US')} ${d > 0 ? 'more' : 'fewer'} than usual`;
  if (l.metric === 'activity') return `${d > 0 ? 'more' : 'fewer'} than usual`;
  return `${minutes(size)} ${word} than usual`;
}

/** How far over or under usual, as a share. */
const gain = (l: Line) => (l.usual ? (l.value - l.usual) / l.usual : 0);
const isBetter = (l: Line) => { const c = comparedToUsual(l); return c != null && c.includes('more'); };

export function goodThing(lines: Line[], activeDays: number): string | null {
  const phrase = (l: Line) => {
    const extra = isBetter(l) ? `, ${comparedToUsual(l)}` : '';
    switch (l.metric) {
      case 'sleep': return `You slept ${show(l, l.value)} a night${extra}`;
      case 'steps': return `You walked ${show(l, l.value)} steps a day${extra}`;
      case 'pulse': return `You had your pulse up for ${show(l, l.value)}${extra}`;
      case 'activity': return `${l.label}${extra}`;
      case 'habit': return l.value === l.target ? `${l.label}: kept every time` : `${l.label}: kept ${l.value} of ${l.target}`;
    }
  };
  const judged = lines.filter((l) => l.hit === true);
  const best = judged.filter((l) => l.metric !== 'habit').sort((a, b) => gain(b) - gain(a))[0] ?? judged[0];
  if (best) return best.metric === 'habit' ? `${phrase(best)}.` : `${phrase(best)}. Goal reached.`;
  const better = lines.filter((l) => l.days > 0 && isBetter(l)).sort((a, b) => gain(b) - gain(a))[0];
  if (better) return `${phrase(better)}.`;
  const partly = lines.filter((l) => l.metric === 'habit' && l.target && l.value / l.target >= 0.5)
    .sort((a, b) => b.value / b.target! - a.value / a.target!)[0];
  if (partly) return `${phrase(partly)}.`;
  if (activeDays > 0) return `You were active on ${days(activeDays)}.`;
  return null;
}

/** Never suggest a sleep goal below 7 hours, the least recommended for adults, however short the nights are. */
const MIN_SLEEP_GOAL = 7 * 60;

/** A target just above what someone manages now. */
function reachable(l: Line, average: number): number {
  switch (l.metric) {
    case 'sleep': return Math.max(MIN_SLEEP_GOAL, round(average + 10, 5));
    case 'steps': return round(average + 500, 250);
    case 'pulse': return Math.max(15, round(average + 15, 15));
    default: return Math.max(1, Math.floor(average + 1e-9) + 1);
  }
}

const targetText = (l: Line, v: number) => l.metric === 'activity' ? `${days(v)} a week`
  : l.metric === 'pulse' ? `${show(l, v)} a week` : `${show(l, v)} a ${l.metric === 'sleep' ? 'night' : 'day'}`;

const hhmm = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** `fellAsleep`: usual time last week in minutes after midnight (23:25 = 1405, 00:10 = 1450), if known. */
export function suggest(lines: Line[], fellAsleep: number | null): Suggestion {
  const withGoal = lines.filter((l) => l.target != null && !l.over);
  if (!withGoal.length) {
    return {
      key: 'none', kind: 'start', focus: 'Set a first goal',
      why: 'With a goal, this page can tell you how you are doing against it. Sleep or steps is an easy start.',
    };
  }
  // Half an hour of missing sleep is only 6 % of the goal but matters as much as a third of a step or pulse goal.
  const share = (l: Line) => ((l.target! - l.value) / l.target!) * (l.metric === 'sleep' ? 5 : 1);
  const worst = withGoal.filter((l) => l.hit === false).sort((a, b) => share(b) - share(a))[0];

  if (worst) {
    const l = worst;
    const average = l.recent.reduce((a, b) => a + b, 0) / (l.recent.length || 1);
    if (l.metric !== 'habit' && l.recent.length === 4 && l.recent.every((v) => v < l.target!)) {
      const newTarget = reachable(l, average);
      if (newTarget < l.target!) {
        return {
          key: l.key, kind: 'lower', newTarget, focus: `${l.label}: ${targetText(l, newTarget)}`,
          why: `This goal was out of reach four weeks running. ${targetText(l, newTarget)} is closer to what you do now, ` +
            'and you can raise it again once that feels easy.',
        };
      }
    }
    const short = l.target! - l.value;
    switch (l.metric) {
      case 'sleep': {
        const earlier = Math.min(30, Math.max(10, Math.ceil(short / 5) * 5));
        const why = `Sleep was ${minutes(Math.max(1, short))} a night under your goal.`;
        if (fellAsleep == null) return { key: l.key, kind: 'tip', focus: `To bed ${earlier} minutes earlier`, why };
        return {
          key: l.key, kind: 'tip', focus: `Asleep by ${hhmm(round(fellAsleep - earlier, 5))} on most nights`,
          why: `${why} You usually fell asleep around ${hhmm(round(fellAsleep, 5))}.`,
        };
      }
      case 'steps': {
        const walk = Math.min(30, Math.max(5, Math.ceil(short / 100 / 5) * 5));
        return {
          key: l.key, kind: 'tip', focus: `A ${walk}-minute walk every day`,
          why: `You were ${Math.max(50, round(short, 50)).toLocaleString('en-US')} steps a day under your goal. ` +
            (short / 100 > 30 ? 'A walk closes a good part of that.' : 'That is about one walk.'),
        };
      }
      case 'pulse': {
        const session = Math.min(45, Math.max(10, Math.ceil(short / 5) * 5));
        return {
          key: l.key, kind: 'tip', focus: `One extra session of ${session} minutes with your pulse up`,
          why: `You were ${minutes(Math.max(1, short))} under your goal. Gym, running or cycling: anything that gets your pulse up counts.`,
        };
      }
      case 'activity':
        return {
          key: l.key, kind: 'tip', focus: `Pick your ${l.target} ${l.activityType} ${l.target === 1 ? 'day' : 'days'} today`,
          why: `It was ${l.value} of ${l.target} last week. Days you've already chosen are easier to keep.`,
        };
      case 'habit':
        return {
          key: l.key, kind: 'tip',
          focus: l.isGame ? `${l.label} at a fixed time, such as with your coffee` : `${l.label}: ${l.value + 1} of ${l.target} this week`,
          why: `You kept ${l.value} of ${l.target} last week. ` +
            (l.isGame ? 'A fixed time makes it easier to remember.' : 'One more is enough to aim for.'),
        };
    }
  }

  const step: Partial<Record<LineMetric, (t: number) => number>> = {
    steps: (t) => t + 500, pulse: (t) => t + 15, activity: (t) => t + 1,
  };
  const limit: Partial<Record<LineMetric, number>> = { steps: 12000, pulse: 300, activity: 5 };
  // Sleep is never raised: enough is enough.
  const ready = withGoal.find((l) => l.hit && step[l.metric] && l.recent.length === 4 &&
    l.recent.every((v) => v >= l.target!) && step[l.metric]!(l.target!) <= limit[l.metric]!);
  if (ready) {
    const newTarget = step[ready.metric]!(ready.target!);
    return {
      key: ready.key, kind: 'raise', newTarget, focus: `${ready.label}: ${targetText(ready, newTarget)}`,
      why: 'You reached this goal four weeks running, so there may be room for a small step up. Staying where you are is fine too.',
    };
  }
  const judged = withGoal.some((l) => l.hit != null);
  return judged
    ? { key: 'none', kind: 'keep', focus: 'Keep doing what you did', why: 'You reached your goals. Nothing needs to change this week.' }
    : { key: 'none', kind: 'keep', focus: 'Give your goals a full week', why: 'There wasn\'t enough data last week to say how your goals went.' };
}
