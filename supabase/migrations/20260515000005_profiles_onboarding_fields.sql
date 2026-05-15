-- Extend profiles with onboarding fields
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS channel_name    TEXT,
  ADD COLUMN IF NOT EXISTS audience        TEXT DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS tone            TEXT DEFAULT 'educational',
  ADD COLUMN IF NOT EXISTS posting_schedule TEXT DEFAULT '3x_week';

-- Allow users to insert their own profile row (created on first sign-in)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'profiles' AND policyname = 'Users can insert their own profile'
  ) THEN
    CREATE POLICY "Users can insert their own profile"
      ON public.profiles FOR INSERT
      WITH CHECK (auth.uid() = id);
  END IF;
END $$;
