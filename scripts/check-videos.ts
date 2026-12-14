/**
 * Re-check every curated video against YouTube oEmbed: the id exists, the video is embeddable, and the
 * title and channel are still the ones recorded in src/content/videos. Needs network access; CI does not
 * run it, so run it before adding a video and before a release.
 *
 *   npm run check:videos
 *   npx tsx scripts/check-videos.ts <youtubeId>…   # look up ids before adding them (prints title and channel)
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

interface Video {
  id: string;
  youtubeId: string;
  title: string;
  channel: string;
}

const DIR = join(import.meta.dirname, '..', 'src/content/videos');

async function oembed(youtubeId: string): Promise<{ title: string; author_name: string } | string> {
  const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${youtubeId}`)}`;
  const res = await fetch(url);
  if (res.status === 401 || res.status === 403) return 'exists but embedding is disabled';
  if (!res.ok) return `HTTP ${res.status} (removed, private or a wrong id)`;
  return (await res.json()) as { title: string; author_name: string };
}

const ids = process.argv.slice(2);
if (ids.length) {
  for (const id of ids) {
    const r = await oembed(id);
    console.log(typeof r === 'string' ? `${id}: ${r}` : `${id}: "${r.title}" — ${r.author_name}`);
  }
  process.exit(0);
}

const videos = readdirSync(DIR)
  .filter((f) => f.endsWith('.yaml'))
  .flatMap((f) => ((parse(readFileSync(join(DIR, f), 'utf8')) ?? []) as Video[]).map((v) => ({ ...v, file: f })));
let bad = 0;
for (const v of videos) {
  const r = await oembed(v.youtubeId);
  const problems =
    typeof r === 'string'
      ? [r]
      : [
          r.title !== v.title && `title is now "${r.title}"`,
          r.author_name !== v.channel && `channel is now "${r.author_name}"`,
        ].filter(Boolean);
  if (problems.length) {
    bad++;
    console.error(`  ✗ ${v.file} ${v.id} (${v.youtubeId}): ${problems.join('; ')}`);
  }
}
console.log(`check-videos: ${videos.length - bad}/${videos.length} ok`);
process.exit(bad ? 1 : 0);
