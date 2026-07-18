import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!   // service role bypasses RLS
);

export async function POST(req: NextRequest) {
  try {
    const { topic, userId, durationMinutes, durationSeconds, language, voice, transitionType, transitionDurationMs, captionStyle, musicEnabled } = await req.json();

    const KOKORO_VOICES = new Set(['af_heart', 'af_bella', 'am_michael', 'am_fenrir']);
    const resolvedVoice =
      typeof voice === 'string' && KOKORO_VOICES.has(voice) ? voice : null;

    if (!topic?.trim()) {
      return NextResponse.json({ error: 'topic is required' }, { status: 400 });
    }

    // Resolve user: prefer auth header, fall back to provided userId, then test UUID
    let resolvedUserId = userId;
    const authHeader = req.headers.get('authorization');
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7);
      const { data: { user } } = await supabase.auth.getUser(token);
      if (user) resolvedUserId = user.id;
    }

    if (!resolvedUserId) {
      // Dev-only fallback: create or find a test profile
      resolvedUserId = '00000000-0000-0000-0000-000000000001';
      await supabase.from('profiles').upsert({
        id: resolvedUserId,
        username: 'dev-test',
        onboarding_completed: true,
      }, { onConflict: 'id' });
    }

    // Create the job record
    const resolvedLanguage = typeof language === 'string' && language ? language : 'en';
    const resolvedDurationMinutes = typeof durationMinutes === 'number' ? durationMinutes : 1;
    const resolvedDurationSeconds =
      typeof durationSeconds === 'number' && durationSeconds > 0 ? Math.round(durationSeconds) : null;
    const VALID_TRANSITIONS = new Set(['cut', 'crossfade', 'slide']);
    const resolvedTransitionType =
      typeof transitionType === 'string' && VALID_TRANSITIONS.has(transitionType) ? transitionType : 'cut';
    const resolvedTransitionMs =
      typeof transitionDurationMs === 'number' && transitionDurationMs > 0 ? Math.round(transitionDurationMs) : 300;
    const VALID_CAPTION_STYLES = new Set(['clean_white', 'bold_yellow', 'bold_box']);
    const resolvedCaptionStyle =
      typeof captionStyle === 'string' && VALID_CAPTION_STYLES.has(captionStyle) ? captionStyle : 'clean_white';
    const resolvedMusicEnabled = typeof musicEnabled === 'boolean' ? musicEnabled : false;

    // Insert only — the worker's Supabase Realtime subscription on
    // video_jobs (status=eq.pending) enqueues this to BullMQ. Enqueuing
    // here too would double-dispatch the same job (two pipeline runs
    // racing on the same jobDir/DB row).
    const { data: job, error } = await supabase
      .from('video_jobs')
      .insert({
        user_id: resolvedUserId,
        topic: topic.trim(),
        status: 'pending',
        duration_minutes: resolvedDurationMinutes,
        duration_seconds: resolvedDurationSeconds,
        transition_type: resolvedTransitionType,
        transition_duration_ms: resolvedTransitionMs,
        caption_style: resolvedCaptionStyle,
        music_enabled: resolvedMusicEnabled,
        language: resolvedLanguage,
        voice: resolvedVoice,
      })
      .select()
      .single();

    if (error || !job) {
      return NextResponse.json({ error: error?.message ?? 'insert failed' }, { status: 500 });
    }

    return NextResponse.json({ job });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
