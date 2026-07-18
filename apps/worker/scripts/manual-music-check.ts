import path from 'path';
import fs from 'fs/promises';
import { spawn } from 'child_process';
import { assembleVideo } from '../src/lib/ffmpeg';

const FIXTURE = 'C:/temp/reelforge/70cfee3a-826e-483d-85e3-b886831a8774';
const OUT = 'C:/temp/music-check';
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';

function probeVolume(filePath: string): Promise<{ mean: number; max: number }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG, ['-i', filePath, '-af', 'volumedetect', '-f', 'null', '-']);
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-1000)}`));
      const mean = Number(stderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/)?.[1]);
      const max = Number(stderr.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/)?.[1]);
      resolve({ mean, max });
    });
    proc.on('error', reject);
  });
}

async function main() {
  const brollDir = path.join(FIXTURE, 'broll');
  const clipPaths = (await fs.readdir(brollDir)).map((f) => path.join(brollDir, f));
  const musicMood = process.argv[2] ?? 'calm';
  const musicPath = path.resolve(process.cwd(), 'assets/music', musicMood, `synth_${musicMood}_1.mp3`);

  const baselineDir = path.join(OUT, 'baseline-no-music');
  const musicDir = path.join(OUT, `with-music-${musicMood}`);

  console.log('Rendering baseline (no music)...');
  const baseline = await assembleVideo({
    jobId: 'music-check-baseline',
    clipPaths,
    scenes: clipPaths.map(() => ({ duration: 12 })),
    audioPath: path.join(FIXTURE, 'narration.mp3'),
    srtPath: path.join(FIXTURE, 'captions.srt'),
    tempDir: baselineDir,
    targetDurationSeconds: 60,
    transitionType: 'cut',
  });

  console.log(`Rendering with music (${musicMood})...`);
  const withMusic = await assembleVideo({
    jobId: `music-check-${musicMood}`,
    clipPaths,
    scenes: clipPaths.map(() => ({ duration: 12 })),
    audioPath: path.join(FIXTURE, 'narration.mp3'),
    srtPath: path.join(FIXTURE, 'captions.srt'),
    tempDir: musicDir,
    targetDurationSeconds: 60,
    transitionType: 'cut',
    musicPath,
  });

  console.log('Probing loudness...');
  const baselineVol = await probeVolume(baseline.shortsPath);
  const mixedVol = await probeVolume(withMusic.shortsPath);

  console.log(JSON.stringify({
    musicMood,
    musicPath,
    baseline: { path: baseline.shortsPath, ...baselineVol },
    withMusic: { path: withMusic.shortsPath, ...mixedVol },
    meanVolumeDeltaDb: +(mixedVol.mean - baselineVol.mean).toFixed(2),
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
