import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { Queue } from 'bullmq';
import Redis from 'ioredis';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!   // service role bypasses RLS
);

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
});
const videoQueue = new Queue('video-pipeline', { connection: redis });

export async function POST(req: NextRequest) {
  try {
    const { topic, userId, durationMinutes, language } = await req.json();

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

    const { data: job, error } = await supabase
      .from('video_jobs')
      .insert({ user_id: resolvedUserId, topic: topic.trim(), status: 'pending', language: resolvedLanguage })
      .select()
      .single();

    if (error || !job) {
      return NextResponse.json({ error: error?.message ?? 'insert failed' }, { status: 500 });
    }

    // Enqueue to BullMQ so the worker picks it up
    await videoQueue.add('generate-video', {
      id: job.id,
      user_id: resolvedUserId,
      topic: topic.trim(),
      status: 'pending',
      duration_minutes: typeof durationMinutes === 'number' ? durationMinutes : 1,
      language: resolvedLanguage,
    }, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    });

    return NextResponse.json({ job });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
