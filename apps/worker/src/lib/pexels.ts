import axios from 'axios';
import fs from 'fs/promises';
import { createWriteStream } from 'fs';
import { pipeline } from 'stream/promises';
import path from 'path';

const PEXELS_BASE = 'https://api.pexels.com/videos';

interface PexelsVideoFile {
  quality: string;
  file_type: string;
  link: string;
  width: number;
  height: number;
}

interface PexelsVideo {
  id: number;
  duration: number;
  video_files: PexelsVideoFile[];
}

interface PexelsSearchResponse {
  videos: PexelsVideo[];
  total_results: number;
}

function pickBestFile(files: PexelsVideoFile[], portrait: boolean): PexelsVideoFile | null {
  const mp4 = files.filter(f => f.file_type === 'video/mp4');
  if (!mp4.length) return null;

  if (portrait) {
    const tall = mp4.filter(f => f.height > f.width && f.height >= 720);
    if (tall.length) return tall.sort((a, b) => b.height - a.height)[0];
  }

  const hd = mp4.filter(f => f.quality === 'hd' || f.quality === 'uhd');
  return hd.length ? hd[0] : mp4[0];
}

async function downloadFile(url: string, destPath: string): Promise<void> {
  const response = await axios.get(url, { responseType: 'stream' });
  await pipeline(response.data, createWriteStream(destPath));
}

async function searchPexels(
  query: string,
  portrait: boolean,
  apiKey: string
): Promise<PexelsVideo[]> {
  const orientation = portrait ? 'portrait' : 'landscape';
  try {
    const { data } = await axios.get<PexelsSearchResponse>(`${PEXELS_BASE}/search`, {
      params: { query, per_page: 5, orientation },
      headers: { Authorization: apiKey },
    });
    if (data.videos.length) return data.videos;
  } catch {
    // fall through to retry without orientation
  }

  // Retry without orientation constraint
  const { data } = await axios.get<PexelsSearchResponse>(`${PEXELS_BASE}/search`, {
    params: { query, per_page: 5 },
    headers: { Authorization: apiKey },
  });
  return data.videos;
}

export async function fetchBroll(
  jobId: string,
  queries: string[],
  tempDir: string,
  portrait = true
): Promise<string[]> {
  const apiKey = process.env.PEXELS_API_KEY;
  if (!apiKey) throw new Error('PEXELS_API_KEY is not set');

  await fs.mkdir(tempDir, { recursive: true });

  const clipPaths: string[] = [];

  for (let i = 0; i < queries.length; i++) {
    const query = queries[i];
    const destPath = path.join(tempDir, `broll_${jobId}_${i}.mp4`);

    try {
      const videos = await searchPexels(query, portrait, apiKey);
      if (!videos.length) throw new Error(`No results for: ${query}`);

      let selectedFile: PexelsVideoFile | null = null;
      for (const video of videos) {
        selectedFile = pickBestFile(video.video_files, portrait);
        if (selectedFile) break;
      }
      if (!selectedFile) throw new Error(`No suitable file for: ${query}`);

      await downloadFile(selectedFile.link, destPath);
      clipPaths.push(destPath);
      console.log(`[Pexels] Downloaded clip ${i + 1}/${queries.length}: "${query}"`);
    } catch (err) {
      console.warn(`[Pexels] Skipping "${query}": ${(err as Error).message}`);
    }
  }

  if (!clipPaths.length) throw new Error('No B-roll clips could be fetched from Pexels');
  return clipPaths;
}
