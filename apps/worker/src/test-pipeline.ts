/**
 * ReelForge integration test pipeline.
 *
 * Usage:
 *   pnpm test:pipeline [topic] [flags]
 *
 * Flags:
 *   --duration <1|2|3|6|10>   video length in minutes (default: 1)
 *   --language <en|es|fr|...>  language code — uses Chatterbox if voice clone exists (default: en)
 *   --skip-tts                skip TTS, use silence stub
 *   --skip-broll              skip Pexels, use placeholder clips
 *   --skip-captions           skip Whisper captioning
 *   --skip-assemble           stop after captions (no FFmpeg)
 *   --skip-upload             skip YouTube upload (default behaviour, always safe)
 *
 * Examples:
 *   pnpm test:pipeline "compound interest explained"
 *   pnpm test:pipeline "anxiety and social media" --duration 3 --language es
 *   pnpm test:pipeline "morning routine" --skip-broll --skip-upload
 */

import 'dotenv/config';
import path from 'path';
import fs from 'fs/promises';
import axios from 'axios';
import { supabase } from '@reelforge/db';
import { generateScript } from './jobs/script';
import { fetchBroll, buildQueryChain } from './lib/pexels';
import { generateCaptions, saveCaptionsSrt } from './lib/captions';
import { assembleVideo } from './lib/ffmpeg';
import { stripScriptMarkers } from './lib/script-markers';
import { getUserVoiceCloneUrl } from './lib/voice-clone';
import type { VisualBrief } from '@reelforge/shared';

// ─── CLI args ─────────────────────────────────────────────────────────

const args     = process.argv.slice(2);
const topic    = args.find(a => !a.startsWith('--')) ?? '5 habits that changed my life';
const duration = Number(args.find(a => a.startsWith('--duration='))?.split('=')[1]
               ?? args[args.indexOf('--duration') + 1]) || 1;
const language = args.find(a => a.startsWith('--language='))?.split('=')[1]
               ?? (args.indexOf('--language') >= 0 ? args[args.indexOf('--language') + 1] : null)
               ?? 'en';

const SKIP_TTS      = args.includes('--skip-tts');
const SKIP_BROLL    = args.includes('--skip-broll');
const SKIP_CAPTIONS = args.includes('--skip-captions');
const SKIP_ASSEMBLE = args.includes('--skip-assemble');

const TEMP_BASE       = process.env.TEMP_DIR || 'C:/temp/reelforge';
const TTS_URL         = process.env.TTS_SERVICE_URL || 'http://localhost:8000';
const CHATTERBOX_URL  = process.env.CHATTERBOX_SERVICE_URL || 'http://localhost:8002';
const TEST_USER       = '00000000-0000-0000-0000-000000000001';

// ─── Helpers ──────────────────────────────────────────────────────────

function ms(start: number) {
  const t = performance.now() - start;
  return t < 1000 ? `${Math.round(t)}ms` : `${(t / 1000).toFixed(1)}s`;
}

function sep(char = '─', len = 52) { return char.repeat(len); }

function printScene(i: number, scene: ReturnType<typeof generateScript> extends Promise<infer S> ? S['scenes'][0] : never, niche: string) {
  const v = scene.visual as VisualBrief | undefined;
  console.log(`\n  Scene ${i + 1} (${scene.duration}s) — "${scene.text}"`);
  if (v) {
    console.log(`  │ primary  : ${v.primary_query}`);
    console.log(`  │ subject  : ${v.subject} | mood: ${v.mood} | comp: ${v.composition}`);
    if (v.negative_terms.length) {
      console.log(`  │ avoid    : [${v.negative_terms.join(', ')}]`);
    }
    const chain = buildQueryChain(v, niche);
    const preview = chain.slice(0, 4).map((q, idx) => `"${q}"`).join(' → ');
    const extra   = chain.length > 4 ? ` (+${chain.length - 4} more)` : '';
    console.log(`  │ chain    : ${preview}${extra}`);
  } else {
    console.log(`  │ query    : ${scene.query} (no visual brief — legacy)`);
  }
}

async function stage<T>(
  label: string,
  fn: () => Promise<T>,
): Promise<T> {
  process.stdout.write(`\n[${label}] `);
  const t = performance.now();
  try {
    const result = await fn();
    console.log(`✓  ${ms(t)}`);
    return result;
  } catch (err: any) {
    console.log(`✗  ${ms(t)}`);
    throw err;
  }
}

// ─── Main ─────────────────────────────────────────────────────────────

async function run() {
  console.log(`\n${sep('═')}`);
  console.log(`  ReelForge Test Pipeline`);
  console.log(sep('═'));
  console.log(`  Topic    : "${topic}"`);
  console.log(`  Duration : ${duration} minute${duration > 1 ? 's' : ''}`);
  console.log(`  Language : ${language}`);
  console.log(`  Skipping : ${[
    SKIP_TTS      && 'TTS',
    SKIP_BROLL    && 'B-Roll',
    SKIP_CAPTIONS && 'Captions',
    SKIP_ASSEMBLE && 'Assemble',
  ].filter(Boolean).join(', ') || 'nothing'}`);
  console.log(sep());

  // Ensure test profile exists
  await supabase.from('profiles').upsert(
    { id: TEST_USER, username: 'dev-test', onboarding_completed: true },
    { onConflict: 'id' },
  );

  const { data: job, error } = await supabase
    .from('video_jobs')
    .insert({ user_id: TEST_USER, topic, status: 'pending', duration_minutes: duration })
    .select()
    .single();

  if (error || !job) { console.error('DB insert failed:', error); process.exit(1); }

  const id     = job.id;
  const jobDir = path.join(TEMP_BASE, id);
  await fs.mkdir(jobDir, { recursive: true });

  console.log(`\n  Job ID  : ${id}`);
  console.log(`  Temp dir: ${jobDir}`);

  const dbUpdate = async (status: string, extra: Record<string, unknown> = {}) =>
    supabase.from('video_jobs').update({ status, ...extra }).eq('id', id);

  const pipelineStart = performance.now();

  try {
    // ── Stage 1: Script ──────────────────────────────────────────────
    await dbUpdate('scripting');
    const script = await stage('1/6  Script', async () => {
      const s = await generateScript(
        topic,
        `Why ${topic} matters right now`,
        topic,
        'Follow for daily tips!',
        duration,
      );

      const wordCount = s.narration.split(/\s+/).length;
      const withVisual = s.scenes.filter(sc => sc.visual).length;
      console.log(`\n       Hook     : "${s.hook}"`);
      console.log(`       Scenes   : ${s.scenes.length}  |  Words: ~${wordCount}  |  Visual briefs: ${withVisual}/${s.scenes.length}`);
      console.log(`       SEO title: "${s.seo_title}"`);
      console.log(`       Tags     : ${s.seo_tags.slice(0, 5).join(', ')}`);

      console.log(`\n  ${sep('·', 48)}`);
      s.scenes.forEach((sc, i) => printScene(i, sc as any, topic));
      console.log();

      await dbUpdate('scripting', { script_json: s });
      return s;
    });

    // ── Stage 2: TTS ─────────────────────────────────────────────────
    await dbUpdate('tts');
    const audioPath = path.join(jobDir, 'narration.mp3');

    await stage('2/6  TTS', async () => {
      if (SKIP_TTS) {
        // Write 1-second silent MP3 stub (44 bytes of valid MP3 header)
        const silence = Buffer.from(
          'fffb9000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
          'hex',
        );
        await fs.writeFile(audioPath, silence);
        console.log(`\n       [skipped] stub audio written`);
        return;
      }
      const cleanText = stripScriptMarkers(script.narration);
      const referenceUrl = await getUserVoiceCloneUrl(TEST_USER, language);

      if (referenceUrl) {
        console.log(`\n       Using Chatterbox voice clone for "${language}"`);
        await axios.post(`${CHATTERBOX_URL}/synthesize`, {
          text: cleanText,
          language,
          reference_url: referenceUrl,
          output_path: audioPath,
        });
      } else {
        console.log(`\n       No voice clone for "${language}" — using edge-tts fallback`);
        await axios.post(`${TTS_URL}/synthesize`, {
          text: cleanText,
          voice: 'af_heart',
          output_path: audioPath,
        });
      }
      const stat = await fs.stat(audioPath);
      console.log(`       Size: ${(stat.size / 1024).toFixed(0)} KB`);
    });

    await dbUpdate('tts', { audio_url: audioPath });

    // ── Stage 3: B-Roll ──────────────────────────────────────────────
    await dbUpdate('fetching_broll');
    const brollDir = path.join(jobDir, 'broll');

    const clipPaths = await stage('3/6  B-Roll', async () => {
      if (SKIP_BROLL) {
        console.log(`\n       [skipped] no clips fetched`);
        return [] as string[];
      }
      const clips = await fetchBroll(id, script.scenes, brollDir, topic);
      console.log(`\n       Downloaded ${clips.length}/${script.scenes.length} clips`);
      return clips;
    });

    // ── Stage 4: Captions ────────────────────────────────────────────
    await dbUpdate('captions');
    const srtPath = path.join(jobDir, 'captions.srt');

    const captionsSrt = await stage('4/6  Captions', async () => {
      if (SKIP_CAPTIONS || SKIP_TTS) {
        await fs.writeFile(srtPath, '');
        console.log(`\n       [skipped]`);
        return '';
      }
      const srt = await generateCaptions(audioPath);
      await saveCaptionsSrt(srt, srtPath);
      const lines = srt.split('\n\n').filter(Boolean).length;
      console.log(`\n       ${lines} caption blocks written`);
      await dbUpdate('captions', { captions_srt: srt });
      return srt;
    });

    // ── Stage 5: Assemble ────────────────────────────────────────────
    if (SKIP_ASSEMBLE || SKIP_BROLL) {
      console.log(`\n[5/6  Assemble] skipped`);
      await dbUpdate('completed');
      console.log(`\n${sep()}`);
      console.log(`  Pipeline complete (assemble skipped)`);
      console.log(`  Total: ${ms(pipelineStart)}`);
      console.log(sep('═'));
      return;
    }

    await dbUpdate('assembling');
    const { shortsPath, youtubePath } = await stage('5/6  Assemble', async () => {
      const result = await assembleVideo({
        jobId: id,
        clipPaths,
        scenes: script.scenes,
        audioPath,
        srtPath,
        tempDir: jobDir,
      });
      console.log(`\n       Shorts : ${result.shortsPath}`);
      console.log(`       YouTube: ${result.youtubePath}`);
      return result;
    });

    // ── Stage 6: Upload (always skipped in test) ─────────────────────
    console.log(`\n[6/6  Upload]  skipped (test run — files saved locally)`);

    await dbUpdate('completed', { shorts_url: shortsPath, youtube_url: youtubePath });

    // ── Summary ──────────────────────────────────────────────────────
    console.log(`\n${sep()}`);
    console.log(`  ✓ Pipeline complete`);
    console.log(`  Total time : ${ms(pipelineStart)}`);
    console.log(`  Shorts     : ${shortsPath}`);
    console.log(`  YouTube    : ${youtubePath}`);
    console.log(sep('═'));

  } catch (err: any) {
    await supabase.from('video_jobs').update({ status: 'failed' }).eq('id', id);
    const detail = err.response?.data ?? err.cause ?? err.message ?? String(err);
    console.error(`\n${sep()}`);
    console.error(`  ✗ FAILED after ${ms(pipelineStart)}`);
    console.error(`  ${detail}`);
    console.error(sep('═'));
    process.exit(1);
  }
}

run();
