-- YouTube account tokens for OAuth2
CREATE TABLE IF NOT EXISTS public.youtube_accounts (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    access_token TEXT NOT NULL,
    refresh_token TEXT NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- RLS Policies
ALTER TABLE public.youtube_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own youtube account" ON public.youtube_accounts FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can update their own youtube account" ON public.youtube_accounts FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own youtube account" ON public.youtube_accounts FOR INSERT WITH CHECK (auth.uid() = user_id);
