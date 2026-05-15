import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs/promises';

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';

export interface AssembleOptions {
  jobId: string;
  clipPaths: string[];
  scenes: Array<{ duration: number }>;
  audioPath: string;
  srtPath: string;
  tempDir: string;
}

export interface AssembleResult {
  shortsPath: string;   // 1080x1920 9:16 — for Shorts / Reels / TikTok
  youtubePath: string;  // 1920x1080 16:9 — for YouTube long-form
}

function runFFmpeg(args: string[], cwd?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG, args, { cwd });
    let stderrBuf = '';
    proc.stderr.on('data', (d: Buffer) => { stderrBuf += d.toString(); });
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited ${code}:\n${stderrBuf.slice(-3000)}`));
    });
    proc.on('error', reject);
  });
}

// Convert SRT to ASS, then patch the Default style for clean white captions
async function srtToAss(srtPath: string, assPath: string): Promise<void> {
  await runFFmpeg(['-y', '-i', srtPath, assPath]);

  const raw = await fs.readFile(assPath, 'utf-8');
  // Replace the auto-generated Default style with our preferred look
  const patched = raw.replace(
    /^Style: Default,.*$/m,
    'Style: Default,Arial,18,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,1,2,10,10,60,1'
  );
  await fs.writeFile(assPath, patched, 'utf-8');
}

// Scale, crop, trim a single clip to the target resolution and duration, strip audio
async function processClip(
  inputPath: string,
  outputPath: string,
  width: number,
  height: number,
  duration: number
): Promise<void> {
  await runFFmpeg([
    '-y', '-i', inputPath,
    '-t', String(duration),
    '-vf', `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=30,setpts=PTS-STARTPTS`,
    '-an',
    '-r', '30',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28',
    outputPath,
  ]);
}

// Write an FFmpeg concat demuxer file
async function writeConcatFile(clips: string[], filePath: string): Promise<void> {
  const lines = clips.map(c => `file '${c.replace(/\\/g, '/')}'`).join('\n');
  await fs.writeFile(filePath, lines, 'utf-8');
}

// Concatenate pre-processed clips (same codec/res, so stream copy is safe)
async function concatClips(concatFilePath: string, outputPath: string): Promise<void> {
  await runFFmpeg([
    '-y', '-f', 'concat', '-safe', '0',
    '-i', concatFilePath,
    '-c', 'copy',
    outputPath,
  ]);
}

// Final pass: loop video to audio length, merge audio, burn subtitles
// Uses cwd=tempDir so subtitle filename can be a bare relative path (avoids Windows drive-letter escaping)
async function finalPass(
  videoPath: string,
  audioPath: string,
  assFilename: string,  // bare filename, relative to cwd
  outputPath: string,
  tempDir: string
): Promise<void> {
  await runFFmpeg(
    [
      '-y',
      '-i', videoPath,
      '-i', audioPath,
      '-vf', `ass=${assFilename}`,
      '-map', '0:v',
      '-map', '1:a',
      '-c:v', 'libx264', '-preset', 'fast', '-crf', '22',
      '-c:a', 'aac', '-b:a', '192k',
      '-shortest',
      '-movflags', '+faststart',
      outputPath,
    ],
    tempDir
  );
}

export async function assembleVideo(opts: AssembleOptions): Promise<AssembleResult> {
  const { jobId, clipPaths, scenes, audioPath, srtPath, tempDir } = opts;
  await fs.mkdir(tempDir, { recursive: true });

  // Convert SRT → ASS once, reuse for both formats
  const assPath = path.join(tempDir, 'captions.ass');
  await srtToAss(srtPath, assPath);

  // --- Process clips for 9:16 (Shorts) ---
  const shortsProcessed: string[] = [];
  for (let i = 0; i < clipPaths.length; i++) {
    const out = path.join(tempDir, `s_clip_${i}.mp4`);
    await processClip(clipPaths[i], out, 1080, 1920, scenes[i]?.duration ?? 8);
    shortsProcessed.push(out);
  }

  // --- Process clips for 16:9 (YouTube) ---
  const ytProcessed: string[] = [];
  for (let i = 0; i < clipPaths.length; i++) {
    const out = path.join(tempDir, `y_clip_${i}.mp4`);
    await processClip(clipPaths[i], out, 1920, 1080, scenes[i]?.duration ?? 8);
    ytProcessed.push(out);
  }

  // --- Concat Shorts clips ---
  const shortsConcatTxt = path.join(tempDir, 'shorts_concat.txt');
  const shortsConcatMp4 = path.join(tempDir, 'shorts_concat.mp4');
  await writeConcatFile(shortsProcessed, shortsConcatTxt);
  await concatClips(shortsConcatTxt, shortsConcatMp4);

  // --- Concat YouTube clips ---
  const ytConcatTxt = path.join(tempDir, 'yt_concat.txt');
  const ytConcatMp4 = path.join(tempDir, 'yt_concat.mp4');
  await writeConcatFile(ytProcessed, ytConcatTxt);
  await concatClips(ytConcatTxt, ytConcatMp4);

  // --- Final pass: audio + subtitles ---
  const shortsOutput = path.join(tempDir, `shorts_${jobId}.mp4`);
  const youtubeOutput = path.join(tempDir, `youtube_${jobId}.mp4`);

  await finalPass(shortsConcatMp4, audioPath, 'captions.ass', shortsOutput, tempDir);
  await finalPass(ytConcatMp4, audioPath, 'captions.ass', youtubeOutput, tempDir);

  // Cleanup intermediates
  const intermediates = [
    ...shortsProcessed, ...ytProcessed,
    shortsConcatTxt, shortsConcatMp4,
    ytConcatTxt, ytConcatMp4,
    assPath,
  ];
  await Promise.allSettled(intermediates.map(f => fs.unlink(f)));

  return { shortsPath: shortsOutput, youtubePath: youtubeOutput };
}
