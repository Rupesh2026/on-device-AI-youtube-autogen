import axios from 'axios';
import fs from 'fs/promises';

const WHISPER_URL = () => process.env.WHISPER_SERVICE_URL || 'http://localhost:8001';

export async function generateCaptions(audioPath: string): Promise<string> {
  const { data } = await axios.post<{ srt: string }>(`${WHISPER_URL()}/transcribe`, {
    audio_path: audioPath,
  });
  return data.srt;
}

export async function saveCaptionsSrt(srtContent: string, outputPath: string): Promise<void> {
  await fs.writeFile(outputPath, srtContent, 'utf-8');
}
