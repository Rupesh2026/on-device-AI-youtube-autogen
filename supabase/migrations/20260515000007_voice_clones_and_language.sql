-- Voice clones: one reference audio per user per language
CREATE TABLE IF NOT EXISTS public.voice_clones (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  language_code TEXT NOT NULL CHECK (language_code IN ('en','es','fr','de','it','pt','hi')),
  storage_path  TEXT NOT NULL,
  storage_url   TEXT NOT NULL,
  duration_secs REAL,
  recorded_at   TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, language_code)
);

CREATE INDEX IF NOT EXISTS idx_voice_clones_user_id ON public.voice_clones(user_id);

ALTER TABLE public.voice_clones ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own voice clones"
  ON public.voice_clones FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Add language selection to video_jobs
ALTER TABLE public.video_jobs
  ADD COLUMN IF NOT EXISTS language TEXT DEFAULT 'en';
