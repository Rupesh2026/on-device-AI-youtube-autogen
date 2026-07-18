import fs from 'fs/promises';
import path from 'path';
import type { SceneItem, VisualBrief } from '@reelforge/shared';

type Mood = VisualBrief['mood'];

// Reuses the exact mood enum already produced per-scene by script generation
// (VisualBriefSchema.mood) as the music-pack folder taxonomy -- no separate
// mood vocabulary to invent or keep in sync.
const MOODS: Mood[] = ['tense', 'upbeat', 'calm', 'dramatic', 'inspiring', 'mysterious', 'urgent'];

const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.m4a', '.ogg']);

// Env override + process.cwd()-relative default, matching TEMP_DIR/
// VIDEO_OUTPUT_DIR's pattern in apps/worker/src/index.ts. process.cwd() is
// apps/worker/ for every real entrypoint (worker process, test-pipeline.ts
// CLI, vitest) since all are launched from that directory.
export const MUSIC_DIR = process.env.MUSIC_DIR || path.join(process.cwd(), 'assets', 'music');

// Majority-vote across scene moods -- there's no dedicated script-level mood
// field, only per-scene visual.mood, so this aggregates the closest
// available signal. Falls back to 'calm' for legacy scripts with no visual
// briefs at all. Ties are broken by iterating the fixed MOODS order (not
// insertion order), so results are deterministic given the same counts.
export function pickDominantMood(scenes: SceneItem[]): Mood {
  const counts = new Map<Mood, number>();
  for (const scene of scenes) {
    const mood = scene.visual?.mood;
    if (!mood) continue;
    counts.set(mood, (counts.get(mood) ?? 0) + 1);
  }
  if (counts.size === 0) return 'calm';

  let best: Mood = 'calm';
  let bestCount = -1;
  for (const mood of MOODS) {
    const count = counts.get(mood) ?? 0;
    if (count > bestCount) {
      best = mood;
      bestCount = count;
    }
  }
  return best;
}

// Uniform random pick. Math.random() is kept as a thin, directly-callable
// dependency (not injected) so tests can mock it and assert a specific pick
// deterministically -- same pattern as other pure helpers in this codebase.
export function pickRandomTrack(files: string[]): string {
  if (files.length === 0) throw new Error('pickRandomTrack: no files to choose from');
  const index = Math.floor(Math.random() * files.length);
  return files[index];
}

async function listAudioFiles(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir);
    return entries.filter((f) => AUDIO_EXTENSIONS.has(path.extname(f).toLowerCase()));
  } catch {
    return []; // directory doesn't exist -- treat as empty, not an error
  }
}

// Never throws -- an empty or missing mood pool (or even a missing music
// directory entirely) skips music for this job rather than failing the
// whole pipeline, mirroring fetchBroll's graceful-degradation philosophy in
// apps/worker/src/lib/pexels.ts: a missing asset shouldn't sink a job whose
// core deliverable (narration + video) is otherwise complete.
export async function selectMusicTrack(scenes: SceneItem[], musicDir: string): Promise<string | null> {
  const mood = pickDominantMood(scenes);
  let dir = path.join(musicDir, mood);
  let files = await listAudioFiles(dir);

  if (files.length === 0) {
    dir = path.join(musicDir, 'general');
    files = await listAudioFiles(dir);
  }
  if (files.length === 0) return null;

  return path.join(dir, pickRandomTrack(files));
}
