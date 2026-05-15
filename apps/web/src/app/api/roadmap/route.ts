import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { videoQueue } from '../../../../worker/src/index';

export async function POST(req: Request) {
  try {
    const { userId, topic } = await req.json();

    if (!userId || !topic) {
      return NextResponse.json({ error: 'Missing userId or topic' }, { status: 400 });
    }

    // Trigger the roadmap generation in the worker
    await videoQueue.add('generate-roadmap', { userId, topic });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Roadmap trigger error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
