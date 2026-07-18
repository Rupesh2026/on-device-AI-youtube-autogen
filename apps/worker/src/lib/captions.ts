import axios from 'axios';
import fs from 'fs/promises';
import { getMediaDuration } from './ffprobe';

const WHISPER_URL = () => process.env.WHISPER_SERVICE_URL || 'http://localhost:8001';

export async function generateCaptions(audioPath: string): Promise<string> {
  // Previously no timeout at all (axios default = infinite wait) -- a
  // genuinely hung Whisper request would block the job forever with no
  // recovery, since BullMQ's lock renewal is independent of job progress.
  // Size a real timeout from the actual narration length instead of a flat
  // guess: whisper-base has no measured transcription rate in this
  // codebase yet, so 1.5x-realtime is a deliberately conservative
  // assumption (commonly faster than realtime on CPU) + 30s fixed for
  // HTTP/file I/O (the model is already loaded at service startup, no
  // per-request load cost). Floor of 120s protects short clips. For 600s
  // of audio this gives ~930s (~15.5min) before failing and letting
  // BullMQ's existing 3-attempt retry take over.
  const audioSeconds = await getMediaDuration(audioPath);
  const timeout = Math.max(120_000, Math.round(audioSeconds * 1500) + 30_000);

  const { data } = await axios.post<{ srt: string }>(
    `${WHISPER_URL()}/transcribe`,
    { audio_path: audioPath },
    { timeout },
  );
  return data.srt;
}

export async function saveCaptionsSrt(srtContent: string, outputPath: string): Promise<void> {
  await fs.writeFile(outputPath, srtContent, 'utf-8');
}
