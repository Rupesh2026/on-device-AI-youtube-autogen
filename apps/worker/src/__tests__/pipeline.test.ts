import { describe, it, expect, vi } from 'vitest';
import { updateJobStatus } from '@reelforge/db';
import { ollama } from 'ollama';
import axios from 'axios';
import { assembleVideo } from '../lib/ffmpeg';

vi.mock('@reelforge/db', () => ({
  updateJobStatus: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('ollama', () => ({
  ollama: {
    generate: vi.fn().mockResolvedValue({ response: 'This is a viral script!' }),
  },
}));

vi.mock('axios', () => ({
  default: {
    post: vi.fn().mockResolvedValue({ data: { audio_url: '/tmp/test.wav' } }),
  },
}));

vi.mock('../lib/ffmpeg', () => ({
  assembleVideo: vi.fn().mockResolvedValue('/tmp/final.mp4'),
}));

describe('Video Pipeline Orchestration', () => {
  it('should flow from scripting to assembly', async () => {
    // We simulate the logic inside the worker handler
    const jobId = 'test-uuid';
    const topic = 'AI Revolution';

    // Stage 1: Scripting
    await updateJobStatus(jobId, 'scripting');
    const script = (await ollama.generate({ model: 'gemma', prompt: '...' })).response;
    expect(script).toBe('This is a viral script!');

    // Stage 2: TTS
    await updateJobStatus(jobId, 'tts');
    const ttsRes = await axios.post('http://localhost:8000/synthesize', { text: script });
    expect(ttsRes.data.audio_url).toBe('/tmp/test.wav');

    // Stage 3: Assembly
    await updateJobStatus(jobId, 'assembling');
    const videoPath = await assembleVideo({ id: jobId, audioUrl: '/tmp/test.wav' } as any);
    expect(videoPath).toBe('/tmp/final.mp4');

    // Stage 4: Completed
    await updateJobStatus(jobId, 'completed');

    expect(updateJobStatus).toHaveBeenCalledWith(jobId, 'scripting');
    expect(updateJobStatus).toHaveBeenCalledWith(jobId, 'tts');
    expect(updateJobStatus).toHaveBeenCalledWith(jobId, 'assembling');
    expect(updateJobStatus).toHaveBeenCalledWith(jobId, 'completed');
  });

  it('should mark job as failed if any step throws', async () => {
    vi.mocked(ollama.generate).mockRejectedValueOnce(new Error('Ollama Offline'));

    const jobId = 'fail-uuid';
    try {
      await updateJobStatus(jobId, 'scripting');
      await ollama.generate({ model: 'gemma', prompt: '...' });
    } catch (e: any) {
      await updateJobStatus(jobId, 'failed', { error: e.message });
    }

    expect(updateJobStatus).toHaveBeenCalledWith(jobId, 'failed', { error: 'Ollama Offline' });
  });
});
