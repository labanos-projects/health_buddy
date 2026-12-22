/**
 * Exercise pictures. Downloaded once from our server and kept on the phone, so workouts also work offline.
 * All built-in pictures are fetched in one go, so the server can't see which workouts someone does.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { EXERCISES } from './library';
import { SERVER } from './server';

const folder = () => new Directory(Paths.document, 'exercise-pictures');
const busy = new Map<string, Promise<string | null>>();

/** The picture's address on the phone, downloading it first if needed. Null when there is none (yet) or no internet. */
export function getPicture(slug: string): Promise<string | null> {
  const running = busy.get(slug);
  if (running) return running;
  const job = (async () => {
    try {
      const dir = folder();
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
      const file = new File(dir, `${slug}.png`);
      if (file.exists) return file.uri;
      // Under another name until it's complete, so a broken download is never shown.
      const part = new File(dir, `${slug}.part`);
      await File.downloadFileAsync(`${SERVER}/image.php?exercise_id=${encodeURIComponent(slug)}`, part, { idempotent: true });
      await part.move(file);
      return new File(dir, `${slug}.png`).uri;
    } catch {
      return null;
    } finally {
      busy.delete(slug);
    }
  })();
  busy.set(slug, job);
  return job;
}

let started = false;
export async function preloadPictures() {
  if (started) return;
  started = true;
  for (const e of EXERCISES) await getPicture(e.slug);
}
