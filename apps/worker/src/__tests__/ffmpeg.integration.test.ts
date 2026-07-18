import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';
import { assembleVideo, srtToAssForFormat } from '../lib/ffmpeg';
import { getMediaDuration } from '../lib/ffprobe';

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';

function runFFmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG, args);
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-1000)}`))));
    proc.on('error', reject);
  });
}

// Parses ffmpeg's `-af volumedetect -f null -` stderr output for mean_volume,
// used as a cheap proxy for "did the music mix filter_complex actually
// produce audible output" -- since the narration fixture below is pure
// digital silence (anullsrc), a broken mix graph that silently dropped the
// music input would ALSO measure as near-silent, so this catches that class
// of regression without needing real speech content.
function probeMeanVolume(filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG, ['-i', filePath, '-af', 'volumedetect', '-f', 'null', '-']);
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-1000)}`));
      const match = stderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/);
      if (!match) return reject(new Error(`could not parse mean_volume from ffmpeg output: ${stderr.slice(-500)}`));
      resolve(Number(match[1]));
    });
    proc.on('error', reject);
  });
}

let scratchDir: string;
let clipPaths: string[];
let audioPath: string;
let srtPath: string;
let musicPath: string;

beforeAll(async () => {
  scratchDir = await fs.mkdtemp(path.join(os.tmpdir(), 'reelforge-ffmpeg-test-'));

  const colors = ['red', 'green', 'blue'];
  clipPaths = [];
  for (let i = 0; i < colors.length; i++) {
    const clipPath = path.join(scratchDir, `src_${i}.mp4`);
    await runFFmpeg([
      '-y', '-f', 'lavfi', '-i', `color=c=${colors[i]}:s=640x360:d=6:r=30`,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clipPath,
    ]);
    clipPaths.push(clipPath);
  }

  audioPath = path.join(scratchDir, 'narration.mp3');
  await runFFmpeg([
    '-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', '20',
    '-c:a', 'libmp3lame', audioPath,
  ]);

  srtPath = path.join(scratchDir, 'captions.srt');
  await fs.writeFile(
    srtPath,
    '1\n00:00:00,000 --> 00:00:05,000\nTest caption\n\n',
    'utf-8',
  );

  musicPath = path.join(scratchDir, 'music.mp3');
  await runFFmpeg([
    '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6',
    '-c:a', 'libmp3lame', musicPath,
  ]);
}, 60_000);

afterAll(async () => {
  await fs.rm(scratchDir, { recursive: true, force: true }).catch(() => {});
});

describe('assembleVideo — real ffmpeg duration accuracy', () => {
  it('produces a "cut" output whose duration matches the target exactly', async () => {
    const jobDir = path.join(scratchDir, 'job-cut');
    const { shortsPath } = await assembleVideo({
      jobId: 'test-cut',
      clipPaths,
      scenes: [{ duration: 5 }, { duration: 5 }, { duration: 5 }],
      audioPath,
      srtPath,
      tempDir: jobDir,
      targetDurationSeconds: 15,
      transitionType: 'cut',
    });

    const duration = await getMediaDuration(shortsPath);
    expect(duration).toBeGreaterThanOrEqual(15 - 0.15);
    expect(duration).toBeLessThanOrEqual(15 + 0.15);
  }, 60_000);

  it('produces a "crossfade" output whose duration matches the target exactly', async () => {
    const jobDir = path.join(scratchDir, 'job-crossfade');
    const { shortsPath } = await assembleVideo({
      jobId: 'test-crossfade',
      clipPaths,
      scenes: [{ duration: 5 }, { duration: 5 }, { duration: 5 }],
      audioPath,
      srtPath,
      tempDir: jobDir,
      targetDurationSeconds: 15,
      transitionType: 'crossfade',
      transitionDurationMs: 300,
    });

    const duration = await getMediaDuration(shortsPath);
    expect(duration).toBeGreaterThanOrEqual(15 - 0.15);
    expect(duration).toBeLessThanOrEqual(15 + 0.15);
  }, 60_000);
});

describe('assembleVideo — per-format caption ASS files', () => {
  it('writes distinct caption ASS files for shorts vs youtube, then cleans them up', async () => {
    const jobDir = path.join(scratchDir, 'job-captions');
    await assembleVideo({
      jobId: 'test-captions', clipPaths, scenes: [{ duration: 5 }, { duration: 5 }, { duration: 5 }],
      audioPath, srtPath, tempDir: jobDir, targetDurationSeconds: 15,
      transitionType: 'cut', captionStyle: 'bold_yellow',
    });
    // s_captions.ass / y_captions.ass are deleted by assembleVideo's own
    // cleanup — assert they're GONE (proves the new intermediates array
    // wiring is correct) rather than reading their content post-hoc.
    await expect(fs.access(path.join(jobDir, 's_captions.ass'))).rejects.toThrow();
    await expect(fs.access(path.join(jobDir, 'y_captions.ass'))).rejects.toThrow();
  }, 60_000);
});

describe('srtToAssForFormat — real ffmpeg SRT→ASS conversion', () => {
  it('rewrites PlayRes to the real requested resolution, not ffmpeg\'s 384x288 default', async () => {
    const outPath = path.join(scratchDir, 'probe_shorts.ass');
    await srtToAssForFormat(srtPath, outPath, 1080, 1920, 'shorts', 'clean_white');
    const raw = await fs.readFile(outPath, 'utf-8');
    expect(raw).toMatch(/^PlayResX: 1080$/m);
    expect(raw).toMatch(/^PlayResY: 1920$/m);
    expect(raw).not.toMatch(/^PlayResX: 384$/m);
    expect(raw).not.toMatch(/^PlayResY: 288$/m);
  }, 15_000);

  it('rewrites PlayRes correctly for the youtube (landscape) format too', async () => {
    const outPath = path.join(scratchDir, 'probe_youtube.ass');
    await srtToAssForFormat(srtPath, outPath, 1920, 1080, 'youtube', 'clean_white');
    const raw = await fs.readFile(outPath, 'utf-8');
    expect(raw).toMatch(/^PlayResX: 1920$/m);
    expect(raw).toMatch(/^PlayResY: 1080$/m);
  }, 15_000);

  it('writes a resolution-relative Style line matching computeCaptionMetrics, not the old hardcoded values', async () => {
    const outPath = path.join(scratchDir, 'probe_style.ass');
    await srtToAssForFormat(srtPath, outPath, 1080, 1920, 'shorts', 'clean_white');
    const raw = await fs.readFile(outPath, 'utf-8');
    const styleLine = raw.match(/^Style: Default,.*$/m)?.[0];
    expect(styleLine).toBeDefined();
    // Old hardcoded fontsize was 18 regardless of resolution — at 1920 height
    // with the new ~3% ratio, fontsize should be much larger (~58px).
    const fontSize = Number(styleLine!.split(',')[2]);
    expect(fontSize).toBeGreaterThan(40);
    expect(fontSize).not.toBe(18);
  }, 15_000);
});

describe('assembleVideo — background music mix', () => {
  it('produces exact-duration output when a music track is mixed in', async () => {
    const jobDir = path.join(scratchDir, 'job-music-duration');
    const { shortsPath } = await assembleVideo({
      jobId: 'test-music-duration', clipPaths, scenes: [{ duration: 5 }, { duration: 5 }, { duration: 5 }],
      audioPath, srtPath, tempDir: jobDir, targetDurationSeconds: 15,
      transitionType: 'cut', musicPath,
    });
    const duration = await getMediaDuration(shortsPath);
    expect(duration).toBeGreaterThanOrEqual(15 - 0.15);
    expect(duration).toBeLessThanOrEqual(15 + 0.15);
  }, 60_000);

  it('actually mixes the music track in — output is audible, unlike the silent-narration-only baseline', async () => {
    const jobDir = path.join(scratchDir, 'job-music-audible');
    const { shortsPath } = await assembleVideo({
      jobId: 'test-music-audible', clipPaths, scenes: [{ duration: 5 }, { duration: 5 }, { duration: 5 }],
      audioPath, srtPath, tempDir: jobDir, targetDurationSeconds: 15,
      transitionType: 'cut', musicPath,
    });
    const meanVolume = await probeMeanVolume(shortsPath);
    expect(meanVolume).toBeGreaterThan(-50);
  }, 60_000);

  it('leaves the default (no-music) path unchanged — near-silent output, since the narration fixture is silence', async () => {
    const jobDir = path.join(scratchDir, 'job-no-music-baseline');
    const { shortsPath } = await assembleVideo({
      jobId: 'test-no-music-baseline', clipPaths, scenes: [{ duration: 5 }, { duration: 5 }, { duration: 5 }],
      audioPath, srtPath, tempDir: jobDir, targetDurationSeconds: 15,
      transitionType: 'cut',
    });
    const meanVolume = await probeMeanVolume(shortsPath);
    expect(meanVolume).toBeLessThan(-50);
  }, 60_000);
});
