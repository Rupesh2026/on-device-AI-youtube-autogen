-- Extend video_jobs with full pipeline fields
ALTER TABLE public.video_jobs
  ADD COLUMN IF NOT EXISTS script_json       JSONB,
  ADD COLUMN IF NOT EXISTS captions_srt      TEXT,
  ADD COLUMN IF NOT EXISTS shorts_url        TEXT,
  ADD COLUMN IF NOT EXISTS youtube_url       TEXT,
  ADD COLUMN IF NOT EXISTS reels_url         TEXT,
  ADD COLUMN IF NOT EXISTS tiktok_url        TEXT,
  ADD COLUMN IF NOT EXISTS pexels_clips      JSONB;

-- Extend published_videos for multi-platform tracking
ALTER TABLE public.published_videos
  ADD COLUMN IF NOT EXISTS platform          TEXT DEFAULT 'youtube',
  ADD COLUMN IF NOT EXISTS platform_video_id TEXT,
  ADD COLUMN IF NOT EXISTS shorts_url        TEXT,
  ADD COLUMN IF NOT EXISTS youtube_url       TEXT,
  ADD COLUMN IF NOT EXISTS reels_url         TEXT,
  ADD COLUMN IF NOT EXISTS tiktok_url        TEXT;

-- Track roadmap_items generating state
ALTER TABLE public.roadmap_items
  ADD COLUMN IF NOT EXISTS script_hook       TEXT;

-- Allow the service role to update any video job (needed by the worker)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'video_jobs'
      AND policyname = 'Service role can update any video job'
  ) THEN
    EXECUTE 'CREATE POLICY "Service role can update any video job" ON public.video_jobs FOR UPDATE USING (true) WITH CHECK (true)';
  END IF;
END;
$$;
