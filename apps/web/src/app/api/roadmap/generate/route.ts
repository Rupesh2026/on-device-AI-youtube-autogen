import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

export async function POST(req: NextRequest) {
  try {
    const { roadmapItemId, topic, userId, language } = await req.json();

    if (!roadmapItemId || !topic || !userId) {
      return NextResponse.json({ error: 'roadmapItemId, topic, userId required' }, { status: 400 });
    }

    const resolvedLanguage = typeof language === 'string' && language ? language : 'en';

    // Insert row — worker picks this up via Supabase Realtime (no direct Redis needed)
    const { data: job, error: jobErr } = await supabase
      .from('video_jobs')
      .insert({ user_id: userId, topic, status: 'pending', language: resolvedLanguage })
      .select()
      .single();

    if (jobErr || !job) {
      return NextResponse.json({ error: jobErr?.message ?? 'insert failed' }, { status: 500 });
    }

    await supabase
      .from('roadmap_items')
      .update({ video_job_id: job.id, status: 'generating' })
      .eq('id', roadmapItemId);

    return NextResponse.json({ job });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'unknown error' },
      { status: 500 },
    );
  }
}
