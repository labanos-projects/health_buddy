/**
 * Turns the JSON files of a Garmin Connect data export (the "Export your data" zip) into Health Buddy rows.
 * Pure logic, no native imports, so it can be tested against a real export in Node.
 *
 * Files used (inside DI_CONNECT/):
 *   DI-Connect-Fitness/*summarizedActivities.json   activities (duration ms, distance cm)
 *   DI-Connect-Aggregator/UDSFile_*.json             daily steps + resting heart rate
 *   DI-Connect-Wellness/*sleepData.json              sleep per night (seconds per stage)
 *   DI-Connect-Wellness/*userBioMetrics.json         weight (grams)
 *   DI-Connect-Metrics/MetricsMaxMetData*.json       VO2max
 *   DI-GOLF/Golf-SCORECARD.json + Golf-COURSE.json   golf rounds
 */
import type { Activity, GolfRound, Measurement, SleepNight } from '../data/schema';

export type FileKind = 'activities' | 'daily' | 'sleep' | 'bio' | 'vo2' | 'golfScorecards' | 'golfCourses';

/** Which export files the import needs. Everything else in the zip (FIT files, etc.) is skipped. */
export function kindOf(path: string): FileKind | null {
  const name = path.split('/').pop() ?? '';
  if (/summarizedActivities\.json$/.test(name)) return 'activities';
  if (/^UDSFile_.*\.json$/.test(name)) return 'daily';
  if (/sleepData\.json$/.test(name)) return 'sleep';
  if (/userBioMetrics\.json$/.test(name)) return 'bio';
  if (/^MetricsMaxMetData.*\.json$/.test(name)) return 'vo2';
  if (name === 'Golf-SCORECARD.json') return 'golfScorecards';
  if (name === 'Golf-COURSE.json') return 'golfCourses';
  return null;
}

/** Map Garmin activity type keys to the app's simple types. Unknown keys are kept as-is. */
const ACTIVITY_TYPES: Record<string, string> = {
  running: 'running', treadmill_running: 'running', trail_running: 'running', track_running: 'running',
  indoor_running: 'running', virtual_run: 'running',
  cycling: 'cycling', road_biking: 'cycling', mountain_biking: 'cycling', gravel_cycling: 'cycling',
  virtual_ride: 'cycling', e_bike_fitness: 'cycling',
  walking: 'walk', casual_walking: 'walk', speed_walking: 'walk',
  hiking: 'hiking',
  golf: 'golf',
  soccer: 'soccer', football: 'soccer',
  handball: 'handball',
  strength_training: 'gym', hiit: 'gym', elliptical: 'gym', indoor_cardio: 'gym', indoor_rowing: 'gym',
  stair_climbing: 'gym', fitness_equipment: 'gym', indoor_cycling: 'gym', cardio: 'gym', training: 'gym',
  yoga: 'yoga', pilates: 'pilates',
  lap_swimming: 'swimming', open_water_swimming: 'swimming', swimming: 'swimming',
};

const round1 = (n: number) => Math.round(n * 10) / 10;
/** Garmin's "local" millisecond timestamps are wall-clock time encoded as if UTC. */
const localMsToDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

type Ids = (key: string) => Promise<string>;
type Base = { createdAt: string; updatedAt: string; source: 'garmin_export'; origin: string };

export interface ParsedExport {
  activities: Activity[];
  measurements: Measurement[];
  sleep: SleepNight[];
  golfRounds: GolfRound[];
}

/** Collects rows from export files one at a time (so big exports don't have to sit in memory as JSON). */
export class GarminExportParser {
  private activities = new Map<string, Omit<Activity, 'id'>>();
  private measurements = new Map<string, Omit<Measurement, 'id'>>(); // key kind:date
  private sleep = new Map<string, Omit<SleepNight, 'id'>>();
  private scorecards: any[] = [];
  private courses = new Map<string, string>();
  private base: Base;

  constructor(now: string) {
    this.base = { createdAt: now, updatedAt: now, source: 'garmin_export', origin: 'Garmin export' };
  }

  add(kind: FileKind, json: unknown) {
    switch (kind) {
      case 'activities': return this.addActivities(json);
      case 'daily': return this.addDaily(json);
      case 'sleep': return this.addSleep(json);
      case 'bio': return this.addBio(json);
      case 'vo2': return this.addVo2(json);
      case 'golfScorecards': this.scorecards.push(...(((json as any)?.data ?? []) as any[])); return;
      case 'golfCourses':
        for (const c of ((json as any)?.data ?? []) as Record<string, unknown>[]) {
          for (const [k, v] of Object.entries(c)) if (typeof v === 'string') this.courses.set(k, v);
        }
        return;
    }
  }

  private addActivities(json: any) {
    const list: any[] = Array.isArray(json) ? json.flatMap((x: any) => x?.summarizedActivitiesExport ?? []) : [];
    for (const a of list) {
      if (a?.activityId == null) continue;
      const begin = a.beginTimestamp ?? a.startTimeGmt;
      const local = a.startTimeLocal ?? begin;
      if (begin == null) continue;
      const typeKey = String(a.activityType ?? 'other');
      this.activities.set(String(a.activityId), {
        ...this.base,
        date: localMsToDate(local),
        type: ACTIVITY_TYPES[typeKey] ?? typeKey,
        durationMin: a.duration ? round1(a.duration / 60000) : null,
        distanceKm: a.distance ? Math.round(a.distance / 1000) / 100 : null, // cm -> km, 2 decimals
        note: a.name && a.name !== typeKey ? String(a.name) : null,
        startAt: new Date(begin).toISOString(),
        avgHr: a.avgHr > 0 ? Math.round(a.avgHr) : null,
      });
    }
  }

  private setMeasurement(kind: string, date: string, value: number, unit: string) {
    this.measurements.set(`${kind}:${date}`, { ...this.base, date, kind, value, unit });
  }

  private addDaily(json: any) {
    for (const d of Array.isArray(json) ? json : []) {
      const date = d?.calendarDate;
      if (!date) continue;
      if (d.totalSteps > 0) this.setMeasurement('steps', date, d.totalSteps, 'steps');
      if (d.restingHeartRate > 0) this.setMeasurement('resting_hr', date, d.restingHeartRate, 'bpm');
      // Intensity minutes: kept as 0 on days the watch was worn (steps > 0), so "no hard minutes" is a real 0.
      if (d.totalSteps > 0 || d.moderateIntensityMinutes != null || d.vigorousIntensityMinutes != null) {
        this.setMeasurement('moderate_min', date, d.moderateIntensityMinutes ?? 0, 'min');
        this.setMeasurement('vigorous_min', date, d.vigorousIntensityMinutes ?? 0, 'min');
      }
    }
  }

  private addBio(json: any) {
    for (const b of Array.isArray(json) ? json : []) {
      const grams = b?.weight?.weight;
      const date = String(b?.metaData?.calendarDate ?? '').slice(0, 10);
      if (grams > 0 && date) this.setMeasurement('weight', date, round1(grams / 1000), 'kg');
    }
  }

  private addVo2(json: any) {
    for (const m of Array.isArray(json) ? json : []) {
      if (!(m?.vo2MaxValue > 0) || !m.calendarDate) continue;
      const key = `vo2max:${m.calendarDate}`;
      const prev = this.measurements.get(key);
      // Several sports can have a value on the same day; keep the highest.
      if (!prev || m.vo2MaxValue > prev.value) this.setMeasurement('vo2max', m.calendarDate, m.vo2MaxValue, 'ml/kg/min');
    }
  }

  private addSleep(json: any) {
    for (const n of Array.isArray(json) ? json : []) {
      if (!n?.calendarDate) continue;
      const deep = n.deepSleepSeconds ?? 0, light = n.lightSleepSeconds ?? 0, rem = n.remSleepSeconds ?? 0;
      const asleep = deep + light + rem;
      if (asleep < 3600) continue; // naps, missing nights
      const hasStages = deep + rem > 0;
      const iso = (s?: string) => (s ? new Date(s.endsWith('Z') ? s : `${s}Z`).toISOString() : '');
      this.sleep.set(n.calendarDate, {
        ...this.base,
        date: n.calendarDate,
        asleepMin: Math.round(asleep / 60),
        deepMin: hasStages ? Math.round(deep / 60) : null,
        remMin: hasStages ? Math.round(rem / 60) : null,
        coreMin: hasStages ? Math.round(light / 60) : null,
        awakeMin: Math.round((n.awakeSleepSeconds ?? 0) / 60),
        startAt: iso(n.sleepStartTimestampGMT),
        endAt: iso(n.sleepEndTimestampGMT),
      });
    }
  }

  async result(idFor: Ids): Promise<ParsedExport> {
    const activities: Activity[] = [];
    for (const [garminId, a] of this.activities) activities.push({ ...a, id: await idFor(`garmin:activity:${garminId}`) });

    const measurements: Measurement[] = [];
    for (const [key, m] of this.measurements) measurements.push({ ...m, id: await idFor(`garmin:${key}`) });

    const sleep: SleepNight[] = [];
    for (const [date, n] of this.sleep) sleep.push({ ...n, id: await idFor(`garmin:sleep:${date}`) });

    const golfRounds: GolfRound[] = [];
    for (const r of this.scorecards) {
      if (r?.inProgress || !(r?.holesCompleted > 0) || !(r?.strokes > 0)) continue;
      const course =
        this.courses.get(String(r.courseSnapshotId)) ?? this.courses.get(String(r.courseGlobalId)) ?? null;
      golfRounds.push({
        ...this.base,
        id: await idFor(`garmin:golf:${r.id}`),
        date: String(r.formattedStartTime ?? r.startTime).slice(0, 10),
        course,
        holes: r.holesCompleted,
        strokes: r.strokes,
        scoreType: r.scoreType ?? null,
        stableford: r.scoreType === 'STABLEFORD' && typeof r.typeScore === 'number' ? r.typeScore : null,
        handicap: typeof r.playerHandicap === 'number' ? r.playerHandicap : null,
        tee: r.teeBox ?? null,
        rating: r.teeBoxRating ?? null,
        slope: r.teeBoxSlope ?? null,
      });
    }

    const byDate = <T extends { date: string }>(a: T, b: T) => a.date.localeCompare(b.date);
    return {
      activities: activities.sort(byDate),
      measurements: measurements.sort(byDate),
      sleep: sleep.sort(byDate),
      golfRounds: golfRounds.sort(byDate),
    };
  }
}
