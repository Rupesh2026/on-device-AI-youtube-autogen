-- Caption style preset for the dashboard's per-job caption-burning pass.
-- Paired with the caption rendering fix in apps/worker/src/lib/ffmpeg.ts
-- (per-format PlayRes + resolution-relative sizing) — this column only
-- selects the font/color/border look; sizing is always computed, never
-- user-chosen.
ALTER TABLE public.video_jobs
  ADD COLUMN IF NOT EXISTS caption_style TEXT DEFAULT 'clean_white';

ALTER TABLE public.video_jobs
  ADD CONSTRAINT video_jobs_caption_style_check
    CHECK (caption_style IN ('clean_white', 'bold_yellow', 'bold_box'));
