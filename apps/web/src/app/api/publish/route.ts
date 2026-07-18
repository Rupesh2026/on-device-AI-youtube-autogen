import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { Queue } from 'bullmq';
import Redis from 'ioredis';

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
});
const videoQueue = new Queue('video-pipeline', { connection: redis });

export async function POST(req: NextRequest) {
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        cookies: {
          getAll() { return cookieStore.getAll(); },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          },
        },
      },
    );

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { jobId } = await req.json();
    if (!jobId) return NextResponse.json({ error: 'jobId required' }, { status: 400 });

    const { data: job, error: jobErr } = await supabase
      .from('video_jobs')
      .select('id, status, user_id, youtube_url')
      .eq('id', jobId)
      .single();

    if (jobErr || !job) return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    if (job.user_id !== user.id) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (job.status !== 'completed') {
      return NextResponse.json({ error: 'Job not completed' }, { status: 400 });
    }
    if (job.youtube_url?.includes('youtube.com')) {
      return NextResponse.json({ error: 'Already published to YouTube' }, { status: 409 });
    }

    const { data: ytAccount } = await supabase
      .from('youtube_accounts')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!ytAccount) {
      return NextResponse.json(
        { error: 'No YouTube account connected. Go to Settings → YouTube.' },
        { status: 400 },
      );
    }

    await videoQueue.add('upload-video', { jobId, userId: user.id }, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    });

    return NextResponse.json({ success: true, message: 'Upload queued' });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'unknown error' },
      { status: 500 },
    );
  }
}
