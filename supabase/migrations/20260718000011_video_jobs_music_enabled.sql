-- Optional per-job background music toggle. Off by default -- narration
-- stays the only audio unless the user explicitly opts in. When enabled,
-- MusicStage (apps/worker/src/pipeline/stages/music.stage.ts) picks a track
-- from a local mood-organized pack and ffmpeg.ts mixes it under the
-- narration at a fixed low volume so narration stays clearly dominant.
ALTER TABLE public.video_jobs
  ADD COLUMN IF NOT EXISTS music_enabled BOOLEAN DEFAULT false;
