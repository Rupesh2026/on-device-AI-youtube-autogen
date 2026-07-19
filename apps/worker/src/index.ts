import "dotenv/config";
import { Worker, Queue } from "bullmq";
import { Redis } from "ioredis";
import { supabase } from "@reelforge/db";
import { VideoJob } from "@reelforge/shared";
import path from "path";
import fs from "fs/promises";

import { generateRoadmap } from "./jobs/roadmap";
import { PipelineRunner } from "./pipeline/runner";
import { PipelineContext } from "./pipeline/context";
import { ScriptingStage } from "./pipeline/stages/scripting.stage";
import { TTSStage } from "./pipeline/stages/tts.stage";
import { BrollStage } from "./pipeline/stages/broll.stage";
import { MusicStage } from "./pipeline/stages/music.stage";
import { CaptionsStage } from "./pipeline/stages/captions.stage";
import { AssemblingStage } from "./pipeline/stages/assembling.stage";
import { PersistenceStage } from "./pipeline/stages/persistence.stage";
import { UploadStage } from "./pipeline/stages/upload.stage";
import { uploadToYouTube } from "./lib/youtube";

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";
const TEMP_BASE = process.env.TEMP_DIR || (process.platform === "win32" ? "C:/temp/reelforge" : "/tmp/reelforge");
const VIDEO_DIR = process.env.VIDEO_OUTPUT_DIR || (process.platform === "win32" ? "C:/reelforge/videos" : "/var/reelforge/videos");

const redis = new Redis(REDIS_URL, { maxRetriesPerRequest: null });
export const videoQueue = new Queue("video-pipeline", { connection: redis });

export async function createVideoJob(jobData: Partial<VideoJob>) {
  return videoQueue.add("generate-video", jobData, {
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
  });
}

export async function triggerRoadmapGeneration(userId: string, topic: string) {
  return videoQueue.add("generate-roadmap", { userId, topic });
}

async function setStatus(id: string, status: string, extra: Record<string, unknown> = {}) {
  await supabase
    .from("video_jobs")
    .update({ status, ...extra, updated_at: new Date().toISOString() })
    .eq("id", id);
}

// Manual re-publish (Publish page → POST /api/publish → 'upload-video' job).
// Uses the videos persisted by PersistenceStage at VIDEO_DIR/<jobId>/*.mp4,
// since the pipeline's own temp jobDir is deleted right after generation.
async function handleManualUpload(jobId: string) {
  const { data: row, error } = await supabase
    .from("video_jobs")
    .select("id, user_id, script_json, language")
    .eq("id", jobId)
    .single();
  if (error || !row) throw new Error(`Job ${jobId} not found`);

  const script = row.script_json as { seo_title?: string; seo_description?: string; seo_tags?: string[] } | null;
  if (!script) throw new Error(`Job ${jobId} has no script metadata to publish with`);

  const shortsPath = path.join(VIDEO_DIR, jobId, "shorts.mp4");
  const youtubePath = path.join(VIDEO_DIR, jobId, "youtube.mp4");
  await fs.access(shortsPath);
  await fs.access(youtubePath);

  const shorts = await uploadToYouTube(
    row.user_id, shortsPath,
    script.seo_title ?? "Untitled", script.seo_description ?? "", script.seo_tags ?? [],
    true, row.language ?? "en",
  );
  const yt = await uploadToYouTube(
    row.user_id, youtubePath,
    script.seo_title ?? "Untitled", script.seo_description ?? "", script.seo_tags ?? [],
    false, row.language ?? "en",
  );

  await supabase
    .from("video_jobs")
    .update({ youtube_url: yt.url, updated_at: new Date().toISOString() })
    .eq("id", jobId);

  await supabase.from("published_videos").insert({
    video_job_id: jobId,
    user_id: row.user_id,
    url: shorts.url,
    shorts_url: shorts.url,
    youtube_url: yt.url,
    platform: "youtube",
    view_count: 0,
  });
}

async function scheduleDailyCron() {
  await videoQueue.add("auto-publish-cron", {}, {
    repeat: { pattern: "0 8 * * *" },
    jobId: "daily-auto-publish",
  });
}
scheduleDailyCron();

interface PendingJobRow {
  id: string;
  user_id: string;
  topic: string;
  language?: string;
  voice?: string;
  duration_minutes?: number;
  duration_seconds?: number | null;
  transition_type?: string;
  transition_duration_ms?: number;
  caption_style?: string;
  music_enabled?: boolean;
}

async function enqueueFromSupabase(row: PendingJobRow) {
  await videoQueue.add("generate-video", {
    id: row.id,
    user_id: row.user_id,
    topic: row.topic,
    status: "pending",
    duration_minutes: row.duration_minutes ?? 1,
    duration_seconds: row.duration_seconds ?? null,
    transition_type: row.transition_type ?? "cut",
    transition_duration_ms: row.transition_duration_ms ?? 300,
    caption_style: row.caption_style ?? "clean_white",
    music_enabled: row.music_enabled ?? false,
    language: row.language ?? "en",
    voice: row.voice ?? null,
  }, {
    jobId: `sb-${row.id}`,
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
  });
}

async function drainPendingJobs() {
  const { data, error } = await supabase
    .from("video_jobs")
    .select("id, user_id, topic, language, voice, duration_minutes, duration_seconds, transition_type, transition_duration_ms, caption_style, music_enabled")
    .eq("status", "pending");
  if (error) { console.error("[Startup] Failed to drain pending jobs:", error.message); return; }
  for (const row of data ?? []) await enqueueFromSupabase(row);
}
drainPendingJobs();

supabase
  .channel("video-jobs-pending")
  .on("postgres_changes", {
    event: "INSERT",
    schema: "public",
    table: "video_jobs",
    filter: "status=eq.pending",
  }, async (payload) => {
    const row = payload.new as PendingJobRow;
    await enqueueFromSupabase(row);
  })
  .subscribe();

const pipelineRunner = new PipelineRunner([
  ScriptingStage,
  TTSStage,
  BrollStage,
  MusicStage,
  CaptionsStage,
  AssemblingStage,
  PersistenceStage,
  UploadStage,
]);

const worker = new Worker(
  "video-pipeline",
  async (job) => {
    if (job.name === "generate-roadmap") {
      await generateRoadmap(job.data.userId, job.data.topic);
      return;
    }

    if (job.name === "upload-video") {
      await handleManualUpload(job.data.jobId);
      return;
    }

    if (job.name !== "generate-video") return;

    const {
      id, user_id, topic, language = "en", voice,
      duration_minutes, duration_seconds,
      transition_type = "cut", transition_duration_ms = 300,
      caption_style = "clean_white", music_enabled = false,
    } = job.data;
    const jobDir = path.join(TEMP_BASE, id);
    await fs.mkdir(jobDir, { recursive: true });

    const VALID_TRANSITIONS = new Set(["cut", "crossfade", "slide"]);
    const VALID_CAPTION_STYLES = new Set(["clean_white", "bold_yellow", "bold_box"]);
    const effectiveDurationSeconds =
      typeof duration_seconds === "number" && duration_seconds > 0
        ? duration_seconds
        : (typeof duration_minutes === "number" ? duration_minutes : 1) * 60;

    const context: PipelineContext = {
      jobId: id,
      userId: user_id,
      topic,
      language,
      voice: voice ?? undefined,
      jobDir,
      durationSeconds: effectiveDurationSeconds,
      transitionType: VALID_TRANSITIONS.has(transition_type) ? transition_type : "cut",
      transitionDurationMs: transition_duration_ms > 0 ? transition_duration_ms : 300,
      captionStyle: VALID_CAPTION_STYLES.has(caption_style) ? caption_style : "clean_white",
      musicEnabled: !!music_enabled,
    };

    try {
      await pipelineRunner.run(context);
    } catch (err: any) {
      await setStatus(id, "failed", { error: err.message });
      throw err;
    } finally {
      await fs.rm(jobDir, { recursive: true, force: true }).catch(() => {});
    }
  },
  {
    connection: redis,
    // Was 2. Dropped to 1 after reproducing live: two jobs both landing on
    // the scripting stage at once sent concurrent requests to the single
    // local Ollama instance -- one got a clean "fetch failed" and retried
    // itself to death, the other hung indefinitely (stream never got a
    // close/error event from the broken connection, no timeout to save it).
    // This box also runs Whisper/Kokoro/Chatterbox/Ollama all as single
    // local service instances with no request queuing of their own, plus
    // real memory pressure (see keep_alive fix in jobs/script.ts) -- two
    // full pipelines at once is a resource-contention problem across
    // every stage, not just scripting. Revisit only if this ever runs on
    // hardware with real GPU headroom and more RAM.
    concurrency: 1,
    limiter: { max: 10, duration: 60_000 },
    // BullMQ's default lockDuration (30s) assumes lock renewal (which fires
    // on its own timer, independent of job progress) never lags behind by
    // more than that. Reproduced live: a 10-minute video job's Script stage
    // alone can legitimately run 12-30+ minutes, and under real system
    // memory pressure (observed: Ollama model reloads ballooning to 20+s,
    // Windows actively memory-compressing) Node's event loop / Redis
    // heartbeat can lag past 30s. When that happens BullMQ's stalled-job
    // detector reissues the job as a NEW attempt while the ORIGINAL
    // attempt's promise chain keeps running uncancelled (Node has no
    // preemptive cancellation) -- both attempts then race on the same
    // jobDir/output files. Reproduced: two concurrent ffmpeg processes
    // writing the same shorts_<jobId>.mp4 simultaneously. A much larger
    // lockDuration (with proportionally-spaced renewal) gives a wide safety
    // margin against exactly this class of transient stall.
    lockDuration: 600_000,
    lockRenewTime: 60_000,
  }
);

worker.on("completed", (job) => console.log(`[Worker] ${job.id} completed`));
worker.on("failed", (job, err) => console.error(`[Worker] ${job?.id} failed:`, err.message));

