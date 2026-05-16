import { createClient } from '@supabase/supabase-js';
import { VideoJob } from '@reelforge/shared';
import ws from 'ws';

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { realtime: { transport: ws } }
);

export async function updateJobStatus(id: string, status: VideoJob['status'], metadata: Partial<VideoJob> = {}) {
  const { error } = await supabase
    .from('video_jobs')
    .update({
      status,
      ...metadata,
      updated_at: new Date().toISOString()
    })
    .eq('id', id);

  if (error) throw error;
}
