import type { CaptionStyleKey } from '../lib/ffmpeg';

export interface PipelineContext {
  jobId: string;
  userId: string;
  topic: string;
  language: string;
  voice?: string;
  jobDir: string;
  durationSeconds: number;
  transitionType: 'cut' | 'crossfade' | 'slide';
  transitionDurationMs: number;
  captionStyle: CaptionStyleKey;
  musicEnabled: boolean;
  musicPath?: string;
  script?: any;
  audioPath?: string;
  clipPaths?: string[];
  srtPath?: string;
  shortsPath?: string;
  youtubePath?: string;
  physicalShortsPath?: string;
  physicalYoutubePath?: string;
}
