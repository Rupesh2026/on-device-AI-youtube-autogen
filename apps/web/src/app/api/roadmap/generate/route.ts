import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { Queue } from 'bullmq';
import Redis from 'ioredis';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
});
const videoQueue = new Queue('video-pipeline', { connection: redis });

export async function POST(req: NextRequest) {
  try {
    const { roadmapItemId, topic, userId, durationMinutes } = await req.json();

    if (!roadmapItemId || !topic || !userId) {
      return NextResponse.json({ error: 'roadmapItemId, topic, userId required' }, { status: 400 });
    }

    // Create the video job
    const { data: job, error: jobErr } = await supabase
      .from('video_jobs')
      .insert({ user_id: userId, topic, status: 'pending' })
      .select()
      .single();

    if (jobErr || !job) {
      return NextResponse.json({ error: jobErr?.message ?? 'insert failed' }, { status: 500 });
    }

    // Link job back to the roadmap item and mark it generating
    await supabase
      .from('roadmap_items')
      .update({ video_job_id: job.id, status: 'generating' })
      .eq('id', roadmapItemId);

    // Enqueue
    await videoQueue.add('generate-video', {
      id: job.id,
      user_id: userId,
      topic,
      status: 'pending',
      duration_minutes: typeof durationMinutes === 'number' ? durationMinutes : 1,
    }, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    });

    return NextResponse.json({ job });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'unknown error' },
      { status: 500 },
    );
  }
}
