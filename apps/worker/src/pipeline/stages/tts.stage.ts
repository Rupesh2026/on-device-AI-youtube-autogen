import { PipelineStage } from "./types";
import { PipelineContext } from "../context";
import { getUserVoiceCloneUrl } from "../../lib/voice-clone";
import { describeError } from "../../lib/error-detail";
import axios from "axios";
import path from "path";
import { supabase } from "@reelforge/db";

const CHATTERBOX_URL = process.env.CHATTERBOX_SERVICE_URL || "http://localhost:8002";
const KOKORO_URL = process.env.KOKORO_SERVICE_URL || "http://localhost:8003";
const TTS_URL = process.env.TTS_SERVICE_URL || "http://localhost:8000";

const DEFAULT_VOICE = "af_heart";
const KOKORO_VOICES = new Set(["af_heart", "af_bella", "am_michael", "am_fenrir"]);

// Map a Kokoro voice id → an edge-tts voice id for the fallback path.
// (tts-service knows af_heart/af_bella/am_michael; am_echo is its male GuyNeural.)
const EDGE_FALLBACK: Record<string, string> = {
  af_heart: "af_heart",
  af_bella: "af_bella",
  am_michael: "am_michael",
  am_fenrir: "am_echo",
};

// Measured Kokoro synthesis compute rate: 526 words -> 84.7s wall-clock
// (~0.16s of COMPUTE per word of input text -- this is processing time, not
// the resulting audio's playback duration). 0.35s/word budgets ~2.2x that
// rate as headroom for CPU load/thermal variance; +60s fixed covers model
// warmup + the WAV->MP3 ffmpeg conversion step, roughly constant regardless
// of narration length. Floor of 120s protects short scripts from an
// unrealistically tight budget on a genuine hang. Applied to Kokoro and
// Chatterbox (both synthesize the whole narration in one local call);
// edge-tts stays a flat 5min -- it's the last-resort fallback after both of
// those, and there's no evidence this session that 300s is too tight for it
// at any length, so a scaled guess there would risk removing the one
// remaining safety net instead of adding one.
function ttsTimeoutMs(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(120_000, Math.round(words * 350) + 60_000);
}

async function checkChatterbox(): Promise<boolean> {
  try {
    const res = await axios.get(`${CHATTERBOX_URL}/health`, { timeout: 5000 });
    return !!(res.data?.model_loaded && !res.data?.model_error);
  } catch {
    return false;
  }
}

// Per-job override wins, else the user's saved default, else the app default.
async function resolveVoice(ctx: PipelineContext): Promise<string> {
  if (ctx.voice && KOKORO_VOICES.has(ctx.voice)) return ctx.voice;
  const { data } = await supabase
    .from("user_settings")
    .select("tts_voice")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  const saved = data?.tts_voice;
  return saved && KOKORO_VOICES.has(saved) ? saved : DEFAULT_VOICE;
}

async function persist(ctx: PipelineContext, audioPath: string) {
  await supabase
    .from("video_jobs")
    .update({ status: "tts", audio_url: audioPath, updated_at: new Date().toISOString() })
    .eq("id", ctx.jobId);
}

export const TTSStage: PipelineStage = {
  name: "tts",
  async execute(ctx: PipelineContext) {
    if (!ctx.script) throw new Error("No script available for TTS stage");

    const audioPath = path.join(ctx.jobDir, "narration.mp3");
    const text = ctx.script.narration;

    // 1. Voice clone (Chatterbox) takes priority when the user has one for the language.
    //    Falls through to Kokoro/edge-tts below on any Chatterbox failure — a clone
    //    hiccup shouldn't sink the whole pipeline.
    const voiceCloneUrl = await getUserVoiceCloneUrl(ctx.userId, ctx.language);
    if (voiceCloneUrl && (await checkChatterbox())) {
      try {
        await axios.post(
          `${CHATTERBOX_URL}/synthesize`,
          { text, language: ctx.language, reference_url: voiceCloneUrl, output_path: audioPath },
          { timeout: ttsTimeoutMs(text) },
        );
        console.log("[TTS] Chatterbox voice clone");
        ctx.audioPath = audioPath;
        await persist(ctx, audioPath);
        return;
      } catch (err: any) {
        console.warn(`[TTS] Chatterbox voice clone failed (${describeError(err)}); falling back to Kokoro`);
      }
    }

    // 2. Kokoro (primary, local, natural) → edge-tts fallback if unreachable.
    const voice = await resolveVoice(ctx);
    try {
      await axios.post(
        `${KOKORO_URL}/synthesize`,
        { text, voice, output_path: audioPath },
        { timeout: ttsTimeoutMs(text) },
      );
      console.log(`[TTS] Kokoro voice=${voice}`);
    } catch (err: any) {
      const edgeVoice = EDGE_FALLBACK[voice] ?? "af_heart";
      console.warn(`[TTS] Kokoro unavailable (${describeError(err)}); falling back to edge-tts voice=${edgeVoice}`);
      await axios.post(
        `${TTS_URL}/synthesize`,
        { text, voice: edgeVoice, output_path: audioPath },
        { timeout: 5 * 60 * 1000 },
      );
    }

    ctx.audioPath = audioPath;
    await persist(ctx, audioPath);
  },
};
