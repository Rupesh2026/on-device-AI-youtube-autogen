-- Add duration_minutes to video_jobs for per-video length control
ALTER TABLE public.video_jobs
  ADD COLUMN IF NOT EXISTS duration_minutes INTEGER DEFAULT 1;
