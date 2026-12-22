/** Minutes as h:mm (e.g. 7:42). */
export const hm = (min: number | null | undefined) =>
  min == null ? '–' : `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;

/** " · Garmin" for rows that came from Garmin (via Apple Health or the export). */
export const originLabel = (o?: string | null) =>
  !o ? '' : o === 'Connect' || o === 'Garmin export' || o === 'Garmin API' ? ' · Garmin' : ` · ${o}`;

export const thousands = (n: number) => Math.round(n).toLocaleString('en-US');

/** "Today", "Yesterday" or e.g. "Mon 8 Dec" for a YYYY-MM-DD date. */
export function dayLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - dt.getTime()) / 86400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Seconds as m:ss, or h:mm:ss from an hour. */
export function clock(seconds: number): string {
  const t = Math.floor(seconds);
  const h = Math.floor(t / 3600);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(Math.floor((t % 3600) / 60))}:${pad(t % 60)}` : `${Math.floor(t / 60)}:${pad(t % 60)}`;
}

/** "14–20 December" or "28 December – 3 January" */
export function weekLabel(from: string, to: string): string {
  const d = (x: string) => { const [y, m, day] = x.split('-').map(Number); return new Date(y, m - 1, day); };
  const a = d(from);
  const b = d(to);
  const month = (x: Date) => x.toLocaleDateString('en-GB', { month: 'long' });
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${month(b)}` : `${a.getDate()} ${month(a)} – ${b.getDate()} ${month(b)}`;
}
