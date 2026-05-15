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

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const TEMP_BASE = process.env.TEMP_DIR || (process.platform === 'win32' ? 'C:/temp/reelforge' : '/tmp/reelforge');
const TTS_URL = process.env.TTS_SERVICE_URL || 'http://localhost:8000';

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
      const { userId, topic } = job.data;
      await generateRoadmap(userId, topic);
      return;
    }

    // ──────────────────────────────────────────
    // VIDEO GENERATION PIPELINE
    // ──────────────────────────────────────────
    const { id, topic, user_id } = job.data;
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

      const script = await generateScript(topic, hook, angle, cta);

      await setStatus(id, 'scripting', {
        script: script.narration,
        script_json: script,
      });

      // ── Stage 2: TTS ───────────────────────
      await setStatus(id, 'tts');
      console.log(`[${id}] Stage 2: TTS synthesis`);

      const audioPath = path.join(jobDir, 'narration.mp3');
      await axios.post(`${TTS_URL}/synthesize`, {
        text: script.narration,
        voice: 'af_heart',
        output_path: audioPath,
      });

      await setStatus(id, 'tts', { audio_url: audioPath });

      // ── Stage 3: Fetch B-roll ──────────────
      await setStatus(id, 'fetching_broll');
      console.log(`[${id}] Stage 3: Fetching B-roll (${script.scenes.length} scenes)`);

      const queries = script.scenes.map(s => s.query);
      const clipPaths = await fetchBroll(id, queries, path.join(jobDir, 'broll'));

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

      // ── Stage 6: Upload ────────────────────
      await setStatus(id, 'uploading');
      console.log(`[${id}] Stage 6: Uploading to YouTube`);

      let shortsUrl = '';
      let youtubeUrl = '';

      try {
        const shorts = await uploadToYouTube(
          user_id, shortsPath,
          script.seo_title, script.seo_description, script.seo_tags,
          true
        );
        shortsUrl = shorts.url;

        const yt = await uploadToYouTube(
          user_id, youtubePath,
          script.seo_title, script.seo_description, script.seo_tags,
          false
        );
        youtubeUrl = yt.url;
      } catch (uploadErr) {
        console.error(`[${id}] YouTube upload error:`, (uploadErr as Error).message);
      }

      // ── Stage 7: Complete ──────────────────
      await setStatus(id, 'completed', { shorts_url: shortsUrl, youtube_url: youtubeUrl });

      await supabase.from('published_videos').insert({
        video_job_id: id,
        user_id,
        url: shortsUrl || youtubeUrl,
        shorts_url: shortsUrl,
        youtube_url: youtubeUrl,
        platform: 'youtube',
        view_count: 0,
      });

      console.log(`[${id}] Done. Shorts: ${shortsUrl || '(no upload)'} | YT: ${youtubeUrl || '(no upload)'}`);

    } catch (err: any) {
      await setStatus(id, 'failed', { error: err.message });
      throw err;
    } finally {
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
