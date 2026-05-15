import { describe, it, expect, vi } from 'vitest';
import { updateJobStatus } from '../index';
import { supabase } from '../index';

vi.mock('@supabase/supabase-js', () => {
  return {
    createClient: vi.fn(() => ({
      from: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockResolvedValue({ error: null }),
    })),
  };
});

describe('Database Utilities', () => {
  it('should call supabase update with correct parameters', async () => {
    const jobId = 'test-uuid';
    const status = 'scripting';
    const metadata = { script: 'Hello world' };

    await updateJobStatus(jobId, status, metadata);

    expect(supabase.from).toHaveBeenCalledWith('video_jobs');
    expect(supabase.update).toHaveBeenCalledWith(expect.objectContaining({
      status: 'scripting',
      script: 'Hello world'
    }));
    expect(supabase.eq).toHaveBeenCalledWith('id', jobId);
  });

  it('should throw error when supabase update fails', async () => {
    const mockError = { message: 'Database connection failed' };

    // Force the last call in the chain to return an error
    (supabase.eq as any).mockResolvedValueOnce({ error: mockError });

    await expect(updateJobStatus('id', 'pending'))
      .rejects.toThrow('Database connection failed');
  });
});
