import 'dotenv/config';
import { Worker, Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { supabase } from '@reelforge/db';
import { VideoJob } from '@reelforge/shared';
import axios from 'axios';
import path from 'path';
import fs from 'fs/promises';

import { generateRoadmap } from './jobs/roadmap';
import { generateScript } from './jobs/script';
import { fetchBroll } from './lib/pexels';
import { generateCaptions, saveCaptionsSrt } from './lib/captions';
import { assembleVideo } from './lib/ffmpeg';
import { uploadToYouTube } from './lib/youtube';
import { stripScriptMarkers } from './lib/script-markers';
import { getUserVoiceCloneUrl } from './lib/voice-clone';

const CHATTERBOX_URL = process.env.CHATTERBOX_SERVICE_URL || 'http://localhost:8002';
const REDIS_URL      = process.env.REDIS_URL || 'redis://localhost:6379';

async function waitForChatterbox(timeoutMs = 5 * 60 * 1000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await axios.get(`${CHATTERBOX_URL}/health`, { timeout: 5000 });
      if (res.data?.model_error) {
        console.warn(`[Chatterbox] Model load error: ${res.data.model_error}`);
        return false;
      }
      if (res.data?.model_loaded) return true;
      console.log('[Chatterbox] Model still loading, waiting…');
    } catch {
      console.warn('[Chatterbox] Service not reachable, retrying…');
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.warn('[Chatterbox] Timed out waiting for model');
  return false;
}
const TEMP_BASE      = process.env.TEMP_DIR || (process.platform === 'win32' ? 'C:/temp/reelforge' : '/tmp/reelforge');
const TTS_URL        = process.env.TTS_SERVICE_URL || 'http://localhost:8000';
// Permanent local storage for finished videos (served by the web app's /api/videos proxy)
const VIDEO_DIR      = process.env.VIDEO_OUTPUT_DIR || (process.platform === 'win32' ? 'C:/reelforge/videos' : '/var/reelforge/videos');

const redis = new Redis(REDIS_URL, { maxRetriesPerRequest: null });

export const videoQueue = new Queue('video-pipeline', { connection: redis });

export async function createVideoJob(jobData: Partial<VideoJob>) {
  return videoQueue.add('generate-video', jobData, {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
  });
}

export async function triggerRoadmapGeneration(userId: string, topic: string) {
  return videoQueue.add('generate-roadmap', { userId, topic });
}

async function setStatus(id: string, status: string, extra: Record<string, unknown> = {}) {
  await supabase
    .from('video_jobs')
    .update({ status, ...extra, updated_at: new Date().toISOString() })
    .eq('id', id);
}

// Schedule once — BullMQ deduplicates by jobId
async function scheduleDailyCron() {
  await videoQueue.add('auto-publish-cron', {}, {
    repeat: { cron: '0 8 * * *' },
    jobId: 'daily-auto-publish',
  });
}
scheduleDailyCron();

// ── Supabase → BullMQ bridge ───────────────────────────────────────────────
// Web (Vercel) writes a `pending` row; worker picks it up here so no direct
// Redis access is needed from the web side.

async function enqueueFromSupabase(row: { id: string; user_id: string; topic: string; language?: string }) {
  await videoQueue.add('generate-video', {
    id: row.id,
    user_id: row.user_id,
    topic: row.topic,
    status: 'pending',
    duration_minutes: 1,
    language: row.language ?? 'en',
  }, {
    jobId: `sb-${row.id}`, // deduplicate: drain + realtime may both fire
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
  });
}

async function drainPendingJobs() {
  const { data, error } = await supabase
    .from('video_jobs')
    .select('id, user_id, topic, language')
    .eq('status', 'pending');

  if (error) { console.error('[Startup] Failed to drain pending jobs:', error.message); return; }

  for (const row of data ?? []) await enqueueFromSupabase(row);
  if (data?.length) console.log(`[Startup] Drained ${data.length} pending job(s)`);
}

drainPendingJobs();

supabase
  .channel('video-jobs-pending')
  .on('postgres_changes', {
    event: 'INSERT',
    schema: 'public',
    table: 'video_jobs',
    filter: 'status=eq.pending',
  }, async (payload) => {
    const row = payload.new as { id: string; user_id: string; topic: string; language?: string };
    console.log(`[Realtime] New job ${row.id} — "${row.topic}"`);
    await enqueueFromSupabase(row);
  })
  .subscribe((status) => console.log(`[Realtime] ${status}`));

// ──────────────────────────────────────────────────────────────────────────

const worker = new Worker(
  'video-pipeline',
  async (job) => {
    // ──────────────────────────────────────────
    // CRON: kick off pending roadmap items
    // ──────────────────────────────────────────
    if (job.name === 'auto-publish-cron') {
      console.log('[Cron] Daily auto-publish triggered');

      const { data: items, error } = await supabase
        .from('roadmap_items')
        .select('id, hook, angle, cta, roadmaps(user_id, topic)')
        .eq('status', 'pending')
        .limit(50);

      if (error) { console.error('[Cron] DB error:', error); return; }

      for (const item of items ?? []) {
        const userId = (item.roadmaps as any)?.user_id;
        const topic = (item.roadmaps as any)?.topic;
        if (!userId || !topic) continue;

        const { data: newJob } = await supabase
          .from('video_jobs')
          .insert({ user_id: userId, topic, status: 'pending' })
          .select()
          .single();

        if (!newJob) continue;

        await createVideoJob({
          id: newJob.id,
          user_id: userId,
          topic,
          status: 'pending',
        });

        await supabase
          .from('roadmap_items')
          .update({ status: 'generating', video_job_id: newJob.id })
          .eq('id', item.id);

        console.log(`[Cron] Queued job ${newJob.id} for "${topic}"`);
      }
      return;
    }

    // ──────────────────────────────────────────
    // ROADMAP GENERATION
    // ──────────────────────────────────────────
    if (job.name === 'generate-roadmap') {
      const { userId, topic, roadmapId } = job.data;
      await generateRoadmap(userId, topic, roadmapId);
      return;
    }

    // ──────────────────────────────────────────
    // MANUAL YOUTUBE UPLOAD
    // ──────────────────────────────────────────
    if (job.name === 'upload-video') {
      const { jobId, userId } = job.data;
      console.log(`[upload-video] Uploading job ${jobId} for user ${userId}`);
      await setStatus(jobId, 'uploading');

      const { data: videoJob, error: jobErr } = await supabase
        .from('video_jobs')
        .select('*')
        .eq('id', jobId)
        .single();

      if (jobErr || !videoJob) throw new Error(`Job ${jobId} not found`);

      const videoJobDir = path.join(VIDEO_DIR, jobId);
      const shortsPath  = path.join(videoJobDir, 'shorts.mp4');
      const youtubePath = path.join(videoJobDir, 'youtube.mp4');

      const title       = videoJob.script_json?.seo_title       ?? videoJob.topic;
      const description = videoJob.script_json?.seo_description ?? '';
      const tags        = videoJob.script_json?.seo_tags        ?? [];

      const shorts = await uploadToYouTube(userId, shortsPath,  title, description, tags, true);
      const yt     = await uploadToYouTube(userId, youtubePath, title, description, tags, false);

      await supabase
        .from('video_jobs')
        .update({ youtube_url: yt.url, updated_at: new Date().toISOString() })
        .eq('id', jobId);

      await supabase.from('published_videos').upsert({
        video_job_id: jobId,
        user_id: userId,
        url:         shorts.url,
        shorts_url:  shorts.url,
        youtube_url: yt.url,
        platform: 'youtube',
      }, { onConflict: 'video_job_id' });

      await setStatus(jobId, 'completed', { youtube_url: yt.url });
      console.log(`[upload-video] Done. Shorts: ${shorts.url} | YouTube: ${yt.url}`);
      return;
    }

    // ──────────────────────────────────────────
    // VIDEO GENERATION PIPELINE
    // ──────────────────────────────────────────
    const { id, topic, user_id, duration_minutes, language = 'en' } = job.data;
    const jobDir = path.join(TEMP_BASE, id);
    await fs.mkdir(jobDir, { recursive: true });

    try {
      // ── Stage 1: Script ────────────────────
      await setStatus(id, 'scripting');
      console.log(`[${id}] Stage 1: Script generation — "${topic}"`);

      const { data: roadmapItem } = await supabase
        .from('roadmap_items')
        .select('hook, angle, cta')
        .eq('video_job_id', id)
        .maybeSingle();

      const hook  = roadmapItem?.hook  ?? `Why ${topic} matters right now`;
      const angle = roadmapItem?.angle ?? topic;
      const cta   = roadmapItem?.cta   ?? 'Follow for daily tips!';

      const script = await generateScript(topic, hook, angle, cta, duration_minutes ?? 1);

      await setStatus(id, 'scripting', {
        script: script.narration,
        script_json: script,
      });

      // ── Stage 2: TTS ───────────────────────
      await setStatus(id, 'tts');
      console.log(`[${id}] Stage 2: TTS synthesis`);

      const audioPath = path.join(jobDir, 'narration.mp3');
      const cleanText = stripScriptMarkers(script.narration);
      const referenceUrl = await getUserVoiceCloneUrl(user_id, language);

      if (referenceUrl) {
        let chatterboxOk = false;
        const modelReady = await waitForChatterbox();

        if (modelReady) {
          try {
            console.log(`[${id}] TTS: Chatterbox voice clone (${language})`);
            await axios.post(`${CHATTERBOX_URL}/synthesize`, {
              text: cleanText,
              language,
              reference_url: referenceUrl,
              output_path: audioPath,
            }, { timeout: 10 * 60 * 1000 });
            chatterboxOk = true;
          } catch (chatterboxErr: any) {
            const reason = chatterboxErr.response?.data?.detail ?? chatterboxErr.message;
            console.warn(`[${id}] TTS: Chatterbox synthesis failed (${reason}), falling back to edge-tts`);
          }
        } else {
          console.warn(`[${id}] TTS: Chatterbox not available, falling back to edge-tts`);
        }

        if (!chatterboxOk) {
          await axios.post(`${TTS_URL}/synthesize`, {
            text: cleanText,
            voice: 'af_heart',
            output_path: audioPath,
          }, { timeout: 5 * 60 * 1000 });
        }
      } else {
        console.log(`[${id}] TTS: edge-tts fallback (no clone for ${language})`);
        await axios.post(`${TTS_URL}/synthesize`, {
          text: cleanText,
          voice: 'af_heart',
          output_path: audioPath,
        }, { timeout: 5 * 60 * 1000 });
      }

      await setStatus(id, 'tts', { audio_url: audioPath });

      // ── Stage 3: Fetch B-roll ──────────────
      await setStatus(id, 'fetching_broll');
      console.log(`[${id}] Stage 3: Fetching B-roll (${script.scenes.length} scenes)`);

      const clipPaths = await fetchBroll(id, script.scenes, path.join(jobDir, 'broll'), topic);

      // ── Stage 4: Captions ──────────────────
      await setStatus(id, 'captions');
      console.log(`[${id}] Stage 4: Generating captions via Whisper`);

      const captionsSrt = await generateCaptions(audioPath);
      const srtPath = path.join(jobDir, 'captions.srt');
      await saveCaptionsSrt(captionsSrt, srtPath);

      await setStatus(id, 'captions', { captions_srt: captionsSrt });

      // ── Stage 5: Assemble ──────────────────
      await setStatus(id, 'assembling');
      console.log(`[${id}] Stage 5: Assembling Shorts + YouTube`);

      const { shortsPath, youtubePath } = await assembleVideo({
        jobId: id,
        clipPaths,
        scenes: script.scenes,
        audioPath,
        srtPath,
        tempDir: jobDir,
      });

      // ── Stage 6: Persist locally ───────────
      await setStatus(id, 'uploading');
      console.log(`[${id}] Stage 6: Saving videos to local storage`);

      // Copy assembled videos to permanent local storage
      const videoJobDir = path.join(VIDEO_DIR, id);
      await fs.mkdir(videoJobDir, { recursive: true });
      const localShortsPath  = path.join(videoJobDir, 'shorts.mp4');
      const localYoutubePath = path.join(videoJobDir, 'youtube.mp4');
      await fs.copyFile(shortsPath, localShortsPath);
      await fs.copyFile(youtubePath, localYoutubePath);

      // Local web-accessible URLs (proxied by /api/videos)
      const localShortsUrl  = `/api/videos/${id}/shorts.mp4`;
      const localYoutubeUrl = `/api/videos/${id}/youtube.mp4`;

      // Try YouTube upload (optional — skip if not configured)
      let ytShortsUrl  = '';
      let ytYoutubeUrl = '';
      try {
        const shorts = await uploadToYouTube(user_id, localShortsPath,
          script.seo_title, script.seo_description, script.seo_tags, true);
        ytShortsUrl = shorts.url;

        const yt = await uploadToYouTube(user_id, localYoutubePath,
          script.seo_title, script.seo_description, script.seo_tags, false);
        ytYoutubeUrl = yt.url;
        console.log(`[${id}] YouTube upload: ${ytShortsUrl}`);
      } catch (uploadErr) {
        console.log(`[${id}] YouTube upload skipped: ${(uploadErr as Error).message}`);
      }

      // ── Stage 7: Complete ──────────────────
      await setStatus(id, 'completed', {
        shorts_url:  localShortsUrl,
        youtube_url: ytYoutubeUrl || localYoutubeUrl,
      });

      await supabase.from('published_videos').insert({
        video_job_id: id,
        user_id,
        url:         ytShortsUrl  || localShortsUrl,
        shorts_url:  localShortsUrl,
        youtube_url: ytYoutubeUrl || localYoutubeUrl,
        platform: 'local',
        view_count: 0,
      });

      console.log(`[${id}] Done. Local: ${localShortsPath}`);

    } catch (err: any) {
      await setStatus(id, 'failed', { error: err.message });
      throw err;
    } finally {
      // Remove only the temp build dir — the copied videos in VIDEO_DIR are kept
      await fs.rm(jobDir, { recursive: true, force: true }).catch(() => {});
    }
  },
  {
    connection: redis,
    concurrency: 2,
    limiter: { max: 10, duration: 60_000 },
  }
);

worker.on('completed', (job) => console.log(`[Worker] ${job.id} completed`));
worker.on('failed', (job, err) => console.error(`[Worker] ${job?.id} failed:`, err.message));
