/**
 * ReelForge integration test pipeline.
 *
 * Usage:
 *   pnpm test:pipeline [topic] [flags]
 *
 * Flags:
 *   --duration <15s|30s|1m|2m|3m|6m|10m|Ns|Nm>  video length (bare number = minutes, default: 1m)
 *   --transition <cut|crossfade|slide>  clip transition (default: cut)
 *   --transition-ms <N>       transition duration in ms (default: 300)
 *   --voice <af_heart|af_bella|am_michael|am_fenrir>  Kokoro voice (default: af_heart)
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
 *   pnpm test:pipeline "quick tip" --duration 30s --transition crossfade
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

function parseDurationSeconds(raw: string | undefined): number {
  if (!raw) return 60; // default: 1 minute
  const m = raw.trim().match(/^(\d+(?:\.\d+)?)(s|m)?$/i);
  if (!m) return 60;
  const value = parseFloat(m[1]);
  const unit = (m[2] ?? 'm').toLowerCase(); // bare number = minutes, back-compat with `--duration 3`
  return unit === 's' ? Math.round(value) : Math.round(value * 60);
}
const durationRaw = args.find(a => a.startsWith('--duration='))?.split('=')[1]
               ?? (args.indexOf('--duration') >= 0 ? args[args.indexOf('--duration') + 1] : undefined);
const durationSeconds = parseDurationSeconds(durationRaw);
const language = args.find(a => a.startsWith('--language='))?.split('=')[1]
               ?? (args.indexOf('--language') >= 0 ? args[args.indexOf('--language') + 1] : null)
               ?? 'en';
const voice    = args.find(a => a.startsWith('--voice='))?.split('=')[1]
               ?? (args.indexOf('--voice') >= 0 ? args[args.indexOf('--voice') + 1] : null)
               ?? 'af_heart';
const VALID_TRANSITIONS = new Set(['cut', 'crossfade', 'slide']);
const transitionRaw = args.find(a => a.startsWith('--transition='))?.split('=')[1]
               ?? (args.indexOf('--transition') >= 0 ? args[args.indexOf('--transition') + 1] : null)
               ?? 'cut';
const transitionType = (VALID_TRANSITIONS.has(transitionRaw) ? transitionRaw : 'cut') as 'cut' | 'crossfade' | 'slide';
const transitionDurationMs = Number(args.find(a => a.startsWith('--transition-ms='))?.split('=')[1]
               ?? args[args.indexOf('--transition-ms') + 1]) || 300;

const SKIP_TTS      = args.includes('--skip-tts');
const SKIP_BROLL    = args.includes('--skip-broll');
const SKIP_CAPTIONS = args.includes('--skip-captions');
const SKIP_ASSEMBLE = args.includes('--skip-assemble');

const TEMP_BASE       = process.env.TEMP_DIR || 'C:/temp/reelforge';
const TTS_URL         = process.env.TTS_SERVICE_URL || 'http://localhost:8000';
const KOKORO_URL      = process.env.KOKORO_SERVICE_URL || 'http://localhost:8003';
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
  console.log(`  Topic      : "${topic}"`);
  console.log(`  Duration   : ${durationSeconds}s`);
  console.log(`  Transition : ${transitionType}${transitionType !== 'cut' ? ` (${transitionDurationMs}ms)` : ''}`);
  console.log(`  Language   : ${language}`);
  console.log(`  Voice      : ${voice}`);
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
    .insert({
      user_id: TEST_USER, topic,
      // NOT 'pending' — this script runs every pipeline stage inline itself
      // (it doesn't go through the BullMQ worker at all). If this row were
      // inserted as 'pending', the live worker's Realtime subscription
      // (filter: status=eq.pending) AND its startup drainPendingJobs() sweep
      // would BOTH also pick it up and reprocess it independently — silently
      // running the entire pipeline twice, wasting compute and competing
      // with this run for Ollama/CPU. 'standalone_test' matches neither the
      // worker's Realtime filter nor its drain query, so it's invisible to
      // the worker; this script's own dbUpdate() calls below still drive it
      // through the normal status progression from here.
      status: 'standalone_test',
      duration_minutes: Math.ceil(durationSeconds / 60),
      duration_seconds: durationSeconds,
      transition_type: transitionType,
      transition_duration_ms: transitionDurationMs,
    })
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
        durationSeconds,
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
        try {
          await axios.post(`${KOKORO_URL}/synthesize`, {
            text: cleanText,
            voice,
            output_path: audioPath,
          }, { timeout: 5 * 60 * 1000 });
          console.log(`\n       Kokoro voice: ${voice}`);
        } catch (err: any) {
          const reason = err?.response?.data?.detail ?? err?.code ?? err?.message ?? String(err);
          console.log(`\n       Kokoro unavailable (${reason}) — edge-tts fallback`);
          await axios.post(`${TTS_URL}/synthesize`, {
            text: cleanText,
            voice,
            output_path: audioPath,
          });
        }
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
        targetDurationSeconds: durationSeconds,
        transitionType,
        transitionDurationMs,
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
