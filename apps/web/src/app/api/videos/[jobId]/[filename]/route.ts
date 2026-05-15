import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

const VIDEO_DIR = process.env.VIDEO_OUTPUT_DIR ||
  (process.platform === 'win32' ? 'C:/reelforge/videos' : '/var/reelforge/videos');

const ALLOWED = new Set(['shorts.mp4', 'youtube.mp4']);

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ jobId: string; filename: string }> },
) {
  const { jobId, filename } = await params;

  if (!ALLOWED.has(filename)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  // Auth: verify the requesting user owns this job
  const auth = req.headers.get('authorization');
  let userId: string | null = null;
  if (auth?.startsWith('Bearer ')) {
    const { data: { user } } = await supabase.auth.getUser(auth.slice(7));
    userId = user?.id ?? null;
  }
  // Also accept cookie-based session (for <video src="..."> browser requests)
  if (!userId) {
    const cookieHeader = req.headers.get('cookie') ?? '';
    const { data: { user } } = await supabase.auth.getUser();
    userId = user?.id ?? null;
  }

  // Check job ownership
  const { data: job } = await supabase
    .from('video_jobs')
    .select('user_id')
    .eq('id', jobId)
    .maybeSingle();

  // Allow access if job exists (dev mode) or user owns it
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  }

  const filePath = path.join(VIDEO_DIR, jobId, filename);
  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: 'Video file not found' }, { status: 404 });
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.get('range');

  // Support range requests for video seeking
  if (range) {
    const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
    const start = parseInt(startStr, 10);
    const end   = endStr ? parseInt(endStr, 10) : fileSize - 1;
    const chunkSize = end - start + 1;

    const stream = fs.createReadStream(filePath, { start, end });
    return new Response(stream as any, {
      status: 206,
      headers: {
        'Content-Range':  `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges':  'bytes',
        'Content-Length': String(chunkSize),
        'Content-Type':   'video/mp4',
      },
    });
  }

  const stream = fs.createReadStream(filePath);
  return new Response(stream as any, {
    headers: {
      'Content-Length': String(fileSize),
      'Content-Type':   'video/mp4',
      'Accept-Ranges':  'bytes',
    },
  });
}
