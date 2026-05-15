create table if not exists public.user_settings (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  pexels_key     text,
  elevenlabs_key text,
  tts_voice      text not null default 'en-US-AriaNeural',
  video_format   text not null default 'shorts',
  updated_at     timestamptz not null default now()
);

alter table public.user_settings enable row level security;

create policy "owner_all" on public.user_settings
  using  (auth.uid() = user_id)
  with check (auth.uid() = user_id);
