-- Exact-duration + transition controls for the dashboard's ad-hoc generator.
-- duration_minutes is untouched: roadmap.tsx / long-form path keep using it as-is.
-- duration_seconds is nullable with no default — NULL means "fall back to
-- duration_minutes * 60" (resolved in apps/worker/src/index.ts).
ALTER TABLE public.video_jobs
  ADD COLUMN IF NOT EXISTS duration_seconds       INTEGER,
  ADD COLUMN IF NOT EXISTS transition_type        TEXT DEFAULT 'cut',
  ADD COLUMN IF NOT EXISTS transition_duration_ms INTEGER DEFAULT 300;

ALTER TABLE public.video_jobs
  ADD CONSTRAINT video_jobs_duration_seconds_range
    CHECK (duration_seconds IS NULL OR duration_seconds BETWEEN 5 AND 1800);
ALTER TABLE public.video_jobs
  ADD CONSTRAINT video_jobs_transition_type_check
    CHECK (transition_type IN ('cut', 'crossfade', 'slide'));
ALTER TABLE public.video_jobs
  ADD CONSTRAINT video_jobs_transition_duration_range
    CHECK (transition_duration_ms BETWEEN 50 AND 2000);

COMMENT ON COLUMN public.video_jobs.duration_seconds IS
  'Exact target duration in seconds for sub-minute presets (15/30/60/custom) from the dashboard. NULL = fall back to duration_minutes*60 (roadmap/long-form path). Precedence resolved in apps/worker/src/index.ts.';
