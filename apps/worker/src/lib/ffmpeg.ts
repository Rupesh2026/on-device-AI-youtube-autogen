import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs/promises';
import { getMediaDuration } from './ffprobe';

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';

// Fixed ratio for the background-music mix (amix, see finalPass) -- kept as
// a constant rather than sidechain-ducked so narration stays predictably
// dominant with zero compressor tuning against variable TTS output levels.
// Tuned against a real narration track (apps/worker/scripts/manual-music-check.ts)
// via a bandpass-filtered volumedetect at the test track's tone frequency,
// isolating the music's actual level in the mix from narration's broadband
// energy (the naive whole-clip mean_volume delta was too insensitive to see
// past narration dominating the aggregate). 0.12 measured only +1.4dB over
// the narration-only baseline in that band (inaudible); 0.4 measured +7.1dB
// (clearly present, still well under narration) -- landed here. Re-tune if
// real (non-placeholder) tracks read markedly louder/quieter once sourced.
const MUSIC_VOLUME = 0.4;

export type TransitionType = 'cut' | 'crossfade' | 'slide';

export interface AssembleOptions {
  jobId: string;
  clipPaths: string[];
  scenes: Array<{ duration: number }>;
  audioPath: string;
  srtPath: string;
  tempDir: string;
  targetDurationSeconds: number;
  transitionType?: TransitionType;
  transitionDurationMs?: number;
  captionStyle?: CaptionStyleKey;
  musicPath?: string;
}

export type CaptionStyleKey = 'clean_white' | 'bold_yellow' | 'bold_box';
export type CaptionFormat = 'shorts' | 'youtube';

export interface CaptionMetrics {
  fontSize: number;
  outline: number;
  shadow: number;
  marginL: number;
  marginR: number;
  marginV: number;
}

// Resolution-relative sizing — no hardcoded per-format pixel constants, so
// this generalizes automatically if either output resolution ever changes.
// Font size is a ratio of HEIGHT: each format's own vertical resolution is
// what determines legible-but-small text. Bottom margin ratio is
// deliberately asymmetric: Shorts/Reels/TikTok overlay native UI (caption
// bar, like/comment rail, username, "..." menu) across roughly the bottom
// 15-20% of the frame, so needs much more clearance than YouTube long-form,
// which only has a thin progress bar / hover controls at the very edge.
const FONT_SIZE_RATIO        = 0.030; // of height
const OUTLINE_RATIO          = 0.09;  // of fontSize
const SHADOW_RATIO           = 0.35;  // of outline
const MARGIN_LR_RATIO        = 0.05;  // of width
const MARGIN_V_RATIO_SHORTS  = 0.18;  // of height — clears Shorts/Reels/TikTok UI
const MARGIN_V_RATIO_YOUTUBE = 0.07;  // of height — clears YouTube's bottom bar

// Pure, no I/O — unit-testable without spawning ffmpeg.
export function computeCaptionMetrics(width: number, height: number, format: CaptionFormat): CaptionMetrics {
  const fontSize = Math.max(12, Math.round(height * FONT_SIZE_RATIO));
  const outline  = Math.max(1, Math.round(fontSize * OUTLINE_RATIO));
  const shadow   = Math.max(0, Math.round(outline * SHADOW_RATIO));
  const marginLR = Math.max(4, Math.round(width * MARGIN_LR_RATIO));
  const marginVRatio = format === 'shorts' ? MARGIN_V_RATIO_SHORTS : MARGIN_V_RATIO_YOUTUBE;
  const marginV  = Math.max(fontSize, Math.round(height * marginVRatio));
  return { fontSize, outline, shadow, marginL: marginLR, marginR: marginLR, marginV };
}

export interface CaptionStylePreset {
  label: string;
  fontName: string;
  primaryColour: string;   // &HAABBGGRR
  secondaryColour: string; // &HAABBGGRR — karaoke un-sung color; unused by static captions today
  outlineColour: string;   // &HAABBGGRR
  backColour: string;      // &HAABBGGRR — drop-shadow color (BorderStyle 1) or opaque box fill (BorderStyle 3)
  bold: 0 | -1;            // ASS boolean: -1 = true, 0 = false
  borderStyle: 1 | 3;      // 1 = outline + drop shadow, 3 = opaque background box
  outlineScale: number;    // multiplier on computeCaptionMetrics().outline
}

// CapCut-style static (non-karaoke) caption presets. Fonts are standard
// pre-installed Windows fonts, resolved via libass's fontconfig backend.
export const CAPTION_STYLES: Record<CaptionStyleKey, CaptionStylePreset> = {
  clean_white: {
    label: 'Clean White',
    fontName: 'Arial',
    primaryColour:   '&H00FFFFFF', // white
    secondaryColour: '&H00FFFFFF',
    outlineColour:   '&H00000000', // black
    backColour:      '&H80000000', // ~50%-alpha black drop shadow
    bold: 0,
    borderStyle: 1,
    outlineScale: 1.0,
  },
  bold_yellow: {
    label: 'Bold Yellow',
    fontName: 'Arial Black',
    primaryColour:   '&H0000FFFF', // yellow (BGR: B=00,G=FF,R=FF)
    secondaryColour: '&H0000FFFF',
    outlineColour:   '&H00000000', // black
    backColour:      '&H80000000',
    bold: -1,
    borderStyle: 1,
    outlineScale: 1.6, // heavier weight needs a heavier stroke to stay legible
  },
  bold_box: {
    label: 'Bold Box',
    fontName: 'Impact',
    primaryColour:   '&H00FFFFFF', // white text
    secondaryColour: '&H00FFFFFF',
    outlineColour:   '&H00000000', // unused visually under BorderStyle=3, kept sane
    backColour:      '&H00000000', // OPAQUE black box (alpha 00 = opaque in ASS, not FF)
    bold: -1,
    borderStyle: 3,
    outlineScale: 2.2, // under BorderStyle=3, Outline is the box's padding, not a stroke
  },
};

// Pure, no I/O — unit-testable string construction. Field order matches
// ffmpeg's real [V4+ Styles] Format header: Name,Fontname,Fontsize,
// PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,
// Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,
// Shadow,Alignment,MarginL,MarginR,MarginV,Encoding.
export function buildAssStyleLine(preset: CaptionStylePreset, metrics: CaptionMetrics): string {
  const outline = Math.max(1, Math.round(metrics.outline * preset.outlineScale));
  const shadow  = preset.borderStyle === 3 ? 0 : metrics.shadow; // boxed captions need no drop shadow
  return [
    'Style: Default',
    preset.fontName,
    metrics.fontSize,
    preset.primaryColour,
    preset.secondaryColour,
    preset.outlineColour,
    preset.backColour,
    preset.bold,
    0, 0, 0,       // Italic, Underline, StrikeOut
    100, 100,      // ScaleX, ScaleY
    0, 0,          // Spacing, Angle
    preset.borderStyle,
    outline,
    shadow,
    2,             // Alignment: bottom-center (already correct upstream — untouched)
    metrics.marginL,
    metrics.marginR,
    metrics.marginV,
    1,             // Encoding
  ].join(',');
}

export interface AssembleResult {
  shortsPath: string;   // 1080x1920 9:16 — for Shorts / Reels / TikTok
  youtubePath: string;  // 1920x1080 16:9 — for YouTube long-form
}

export interface ClipTrimPlan {
  trims: number[];                 // seconds each source clip should be trimmed to
  padSeconds: number;               // extra tpad seconds needed on the LAST clip (0 if B-roll was sufficient)
  effectiveContentSeconds: number;  // sum(trims) target BEFORE transition-overlap subtraction
}

// Pure, no I/O — computes how long to trim each source clip so that, once
// concatenated (with `transitionSeconds` of overlap eaten by each xfade
// junction, 0 for 'cut'), the total lands EXACTLY on targetDurationSeconds.
// This is what makes "output strictly matches the selected duration" true
// regardless of how much B-roll Pexels actually returned.
export function computeClipTrims(
  sourceDurations: number[],   // real probed length of each raw clip, same order as clipPaths
  sceneDurationHints: number[],// scene.duration values aligned 1:1 with clipPaths, or [] to force equal weighting
  targetDurationSeconds: number,
  transitionSeconds: number,   // 0 for 'cut'
): ClipTrimPlan {
  const n = sourceDurations.length;
  if (n === 0) throw new Error('computeClipTrims: no clips');

  const overlapTotal = n > 1 ? (n - 1) * transitionSeconds : 0;
  const effectiveContentSeconds = targetDurationSeconds + overlapTotal;

  const hintsValid = sceneDurationHints.length === n && sceneDurationHints.every((d) => d > 0);
  const rawWeights = hintsValid ? sceneDurationHints : new Array(n).fill(1);
  const weightSum = rawWeights.reduce((a, b) => a + b, 0);
  const weights = rawWeights.map((w) => w / weightSum);

  const floor = Math.min(...sourceDurations, Math.max(0.5, transitionSeconds * 1.2));

  // Pass 1: ideal proportional allocation, clamped to each clip's real source length
  const trims = weights.map((w, i) => Math.min(Math.max(floor, effectiveContentSeconds * w), sourceDurations[i]));

  // Pass 2: redistribute whatever Pass 1 couldn't allocate (clamped clips) across clips with slack
  const allocated = trims.reduce((a, b) => a + b, 0);
  const deficit = effectiveContentSeconds - allocated;
  if (deficit > 0.05) {
    const slack = sourceDurations.map((src, i) => Math.max(0, src - trims[i]));
    const totalSlack = slack.reduce((a, b) => a + b, 0);
    if (totalSlack > 0) {
      for (let i = 0; i < n; i++) {
        trims[i] = Math.min(sourceDurations[i], trims[i] + deficit * (slack[i] / totalSlack));
      }
    }
  }

  const totalTrim = trims.reduce((a, b) => a + b, 0);
  // Round to millisecond precision and clamp sub-millisecond residue to 0 —
  // floating-point arithmetic above can leave a value like 1.77e-15 instead
  // of exactly 0, which ffmpeg's duration parser rejects outright (scientific
  // notation isn't a valid -t/tpad duration string).
  const rawPad = Math.max(0, effectiveContentSeconds - totalTrim);
  const padSeconds = rawPad < 0.001 ? 0 : Math.round(rawPad * 1000) / 1000; // genuine B-roll shortage → pad last clip

  return { trims: trims.map((t) => Math.round(t * 1000) / 1000), padSeconds, effectiveContentSeconds };
}

// Pure, no I/O — builds the -filter_complex graph string chaining N clips
// through sequential xfade nodes. Each merge shortens the running total by
// `transitionSeconds` (the overlap), so the final duration equals
// sum(trims) - (n-1)*transitionSeconds — exactly what computeClipTrims's
// effectiveContentSeconds budgeted for.
export function buildXfadeFilterGraph(
  clipCount: number,
  trims: number[],
  transitionSeconds: number,
  transitionType: 'crossfade' | 'slide',
): { filterComplex: string; outputLabel: string } {
  if (clipCount < 2) throw new Error('xfade requires at least 2 clips');
  const xfadeName = transitionType === 'crossfade' ? 'fade' : 'slideleft';

  const parts: string[] = [];
  let prevLabel = '0:v';
  let cumulative = trims[0];

  for (let i = 1; i < clipCount; i++) {
    const offset = +(cumulative - transitionSeconds).toFixed(3);
    const outLabel = i === clipCount - 1 ? 'vout' : `x${i}`;
    parts.push(`[${prevLabel}][${i}:v]xfade=transition=${xfadeName}:duration=${transitionSeconds}:offset=${offset}[${outLabel}]`);
    prevLabel = outLabel;
    cumulative = cumulative + trims[i] - transitionSeconds;
  }

  return { filterComplex: parts.join(';'), outputLabel: 'vout' };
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

// Convert SRT → ASS for ONE specific output format, then patch BOTH the
// PlayRes canvas and the Default style to match that format's real
// resolution. ffmpeg's SRT→ASS auto-conversion hardcodes a 384x288 script
// canvas (SRT carries no resolution metadata) — previously this was NEVER
// rewritten, so libass scaled a mismatched-aspect canvas onto both the
// 1080x1920 and 1920x1080 frames unpredictably (root cause of captions
// rendering "all over the video"). Rewriting PlayRes to the ACTUAL output
// resolution means the patched absolute-pixel Style line below renders 1:1,
// with no additional libass scaling in play.
export async function srtToAssForFormat(
  srtPath: string,
  assPath: string,
  width: number,
  height: number,
  format: CaptionFormat,
  captionStyle: CaptionStyleKey,
): Promise<void> {
  await runFFmpeg(['-y', '-i', srtPath, assPath]);

  const raw = await fs.readFile(assPath, 'utf-8');
  const preset  = CAPTION_STYLES[captionStyle] ?? CAPTION_STYLES.clean_white;
  const metrics = computeCaptionMetrics(width, height, format);
  const styleLine = buildAssStyleLine(preset, metrics);

  const patched = raw
    .replace(/^PlayResX:.*$/m, `PlayResX: ${width}`)
    .replace(/^PlayResY:.*$/m, `PlayResY: ${height}`)
    .replace(/^Style: Default,.*$/m, styleLine);

  await fs.writeFile(assPath, patched, 'utf-8');
}

// Scale, crop, trim a single clip to the target resolution and duration, strip audio.
// padSeconds (only ever nonzero on the last clip) freeze-extends the final frame via
// tpad when the available B-roll is shorter than the target duration — the input-side
// `-t duration` caps how much source is read, the output-side `-t (duration+padSeconds)`
// caps the (possibly tpad-extended) result so it doesn't get re-clipped back down.
async function processClip(
  inputPath: string,
  outputPath: string,
  width: number,
  height: number,
  duration: number,
  padSeconds = 0,
): Promise<void> {
  // .toFixed(3) — never emit scientific notation (e.g. "1.77e-15") to ffmpeg's
  // duration parser, which floating-point arithmetic upstream can otherwise produce.
  const outputDuration = duration + padSeconds;
  const vfParts = [
    `scale=${width}:${height}:force_original_aspect_ratio=increase`,
    `crop=${width}:${height}`,
    `fps=30`,
    `setpts=PTS-STARTPTS`,
  ];
  if (padSeconds > 0.001) vfParts.push(`tpad=stop_mode=clone:stop_duration=${padSeconds.toFixed(3)}`);

  await runFFmpeg([
    '-y',
    '-t', duration.toFixed(3),
    '-i', inputPath,
    '-t', outputDuration.toFixed(3),
    '-vf', vfParts.join(','),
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

// Concatenate pre-processed clips through an xfade filter_complex chain
// (crossfade/slide). Inputs already share resolution/fps/no-audio (processClip
// output), so the graph only needs to chain xfade nodes — no rescaling here.
async function xfadeConcat(
  clipPaths: string[],
  trims: number[],
  transitionSeconds: number,
  transitionType: 'crossfade' | 'slide',
  outputPath: string,
): Promise<void> {
  const { filterComplex, outputLabel } = buildXfadeFilterGraph(clipPaths.length, trims, transitionSeconds, transitionType);
  const inputArgs = clipPaths.flatMap((p) => ['-i', p]);
  await runFFmpeg([
    '-y', ...inputArgs,
    '-filter_complex', filterComplex,
    '-map', `[${outputLabel}]`,
    '-r', '30',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28',
    outputPath,
  ]);
}

// Final pass: merge audio, burn subtitles, and hard-cap the output at
// targetDurationSeconds. apad pads narration with silence if TTS ran short;
// -t T (replacing the old -shortest) guarantees the container is exactly T
// seconds regardless of whether video/audio were longer or shorter than
// target. Tradeoff, accepted deliberately: narration longer than T gets cut
// off at the boundary — extending video to match an overrun narration would
// defeat the point of an exact-duration Shorts feature.
// Uses cwd=tempDir so subtitle filename can be a bare relative path (avoids Windows drive-letter escaping)
async function finalPass(
  videoPath: string,
  audioPath: string,
  assFilename: string,  // bare filename, relative to cwd
  outputPath: string,
  tempDir: string,
  targetDurationSeconds: number,
  musicPath?: string,
): Promise<void> {
  const durationStr = targetDurationSeconds.toFixed(3);
  const baseArgs = ['-y', '-i', videoPath, '-i', audioPath];
  const outputArgs = [
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '22',
    '-c:a', 'aac', '-b:a', '192k',
    '-t', durationStr,
    '-movflags', '+faststart',
    outputPath,
  ];

  // No music (the default/existing path): behavior is byte-for-byte
  // unchanged from before background music existed -- zero regression risk.
  if (!musicPath) {
    await runFFmpeg(
      [
        ...baseArgs,
        '-vf', `ass=${assFilename}`,
        '-af', `apad=whole_dur=${durationStr}`,
        '-map', '0:v',
        '-map', '1:a',
        ...outputArgs,
      ],
      tempDir,
    );
    return;
  }

  // Music enabled: mix narration + a fixed low-volume looped music bed via
  // -filter_complex -- amix can't be expressed in the simple -af syntax
  // once there are two independently-labeled audio inputs to combine.
  // -vf stays as a separate simple filtergraph on the (still-implicit)
  // video stream; -vf and -filter_complex coexist fine as long as the
  // complex graph doesn't itself touch the video input, which this doesn't.
  // -stream_loop -1 loops a short track to cover any narration length; the
  // -t hard cap in outputArgs truncates it correctly regardless of loop
  // count. normalize=0 on amix is required so MUSIC_VOLUME is the literal
  // final ratio, not further halved by amix's default auto-loudness
  // compensation.
  const filterComplex =
    `[1:a]apad=whole_dur=${durationStr}[narr];` +
    `[2:a]volume=${MUSIC_VOLUME}[bgm];` +
    `[narr][bgm]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]`;

  await runFFmpeg(
    [
      ...baseArgs,
      '-stream_loop', '-1', '-i', musicPath,
      '-filter_complex', filterComplex,
      '-vf', `ass=${assFilename}`,
      '-map', '0:v',
      '-map', '[aout]',
      ...outputArgs,
    ],
    tempDir,
  );
}

const SHORTS_WIDTH = 1080, SHORTS_HEIGHT = 1920;
const YOUTUBE_WIDTH = 1920, YOUTUBE_HEIGHT = 1080;

export async function assembleVideo(opts: AssembleOptions): Promise<AssembleResult> {
  const {
    jobId, clipPaths, scenes, audioPath, srtPath, tempDir,
    targetDurationSeconds, transitionType = 'cut', transitionDurationMs = 300,
    captionStyle = 'clean_white', musicPath,
  } = opts;
  await fs.mkdir(tempDir, { recursive: true });

  // Convert SRT → ASS once PER FORMAT — each gets its own PlayRes canvas
  // matching its real output resolution, plus a resolution-relative Style
  // line (see srtToAssForFormat). Previously a single shared captions.ass
  // (with a mismatched 384x288 canvas) was burned into both outputs.
  const shortsAssPath  = path.join(tempDir, 's_captions.ass');
  const youtubeAssPath = path.join(tempDir, 'y_captions.ass');
  await Promise.all([
    srtToAssForFormat(srtPath, shortsAssPath,  SHORTS_WIDTH,  SHORTS_HEIGHT,  'shorts',  captionStyle),
    srtToAssForFormat(srtPath, youtubeAssPath, YOUTUBE_WIDTH, YOUTUBE_HEIGHT, 'youtube', captionStyle),
  ]);

  // Probe real clip lengths once and compute a single trim plan — resolution-
  // independent, so it's reused for both the shorts and youtube passes. This
  // is what makes the final output hit targetDurationSeconds exactly.
  const transitionSeconds = transitionType === 'cut' ? 0 : transitionDurationMs / 1000;
  const sourceDurations = await Promise.all(clipPaths.map((p) => getMediaDuration(p)));
  const sceneDurationHints = clipPaths.map((_, i) => scenes[i]?.duration ?? 0);
  const plan = computeClipTrims(sourceDurations, sceneDurationHints, targetDurationSeconds, transitionSeconds);

  const intermediates: string[] = [shortsAssPath, youtubeAssPath];

  async function buildFormat(width: number, height: number, prefix: 's' | 'y'): Promise<string> {
    const processed: string[] = [];
    for (let i = 0; i < clipPaths.length; i++) {
      const out = path.join(tempDir, `${prefix}_clip_${i}.mp4`);
      const isLast = i === clipPaths.length - 1;
      await processClip(clipPaths[i], out, width, height, plan.trims[i], isLast ? plan.padSeconds : 0);
      processed.push(out);
    }
    intermediates.push(...processed);

    if (transitionType === 'cut') {
      const concatTxt = path.join(tempDir, `${prefix}_concat.txt`);
      const concatMp4 = path.join(tempDir, `${prefix}_concat.mp4`);
      await writeConcatFile(processed, concatTxt);
      await concatClips(concatTxt, concatMp4);
      intermediates.push(concatTxt, concatMp4);
      return concatMp4;
    }

    const xfadeOut = path.join(tempDir, `${prefix}_xfade.mp4`);
    await xfadeConcat(processed, plan.trims, transitionSeconds, transitionType, xfadeOut);
    intermediates.push(xfadeOut);
    return xfadeOut;
  }

  // --- Process + concat clips for 9:16 (Shorts) and 16:9 (YouTube) ---
  const shortsConcatMp4 = await buildFormat(SHORTS_WIDTH, SHORTS_HEIGHT, 's');
  const ytConcatMp4 = await buildFormat(YOUTUBE_WIDTH, YOUTUBE_HEIGHT, 'y');

  // --- Final pass: audio + subtitles, hard-capped to the target duration ---
  const shortsOutput = path.join(tempDir, `shorts_${jobId}.mp4`);
  const youtubeOutput = path.join(tempDir, `youtube_${jobId}.mp4`);

  await finalPass(shortsConcatMp4, audioPath, 's_captions.ass', shortsOutput, tempDir, targetDurationSeconds, musicPath);
  await finalPass(ytConcatMp4, audioPath, 'y_captions.ass', youtubeOutput, tempDir, targetDurationSeconds, musicPath);

  // Cleanup intermediates
  await Promise.allSettled(intermediates.map((f) => fs.unlink(f)));

  return { shortsPath: shortsOutput, youtubePath: youtubeOutput };
}
