import { z } from 'zod';

export const JobStatusSchema = z.enum([
  'pending',
  'scripting',
  'fetching_broll',
  'tts',
  'captions',
  'assembling',
  'uploading',
  'completed',
  'failed',
]);

export type JobStatus = z.infer<typeof JobStatusSchema>;

export const VideoFormatSchema = z.enum(['shorts', 'youtube', 'reels', 'tiktok']);
export type VideoFormat = z.infer<typeof VideoFormatSchema>;

export const SceneItemSchema = z.object({
  query: z.string(),
  duration: z.number(),
  text: z.string(),
});
export type SceneItem = z.infer<typeof SceneItemSchema>;

export const ScriptOutputSchema = z.object({
  hook: z.string(),
  narration: z.string(),
  scenes: z.array(SceneItemSchema),
  cta: z.string(),
  seo_title: z.string(),
  seo_description: z.string(),
  seo_tags: z.array(z.string()),
});
export type ScriptOutput = z.infer<typeof ScriptOutputSchema>;

export const VideoJobSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string(),
  status: JobStatusSchema,
  topic: z.string(),
  script: z.string().optional(),
  script_json: ScriptOutputSchema.optional(),
  audio_url: z.string().optional(),
  captions_srt: z.string().optional(),
  shorts_url: z.string().optional(),
  youtube_url: z.string().optional(),
  reels_url: z.string().optional(),
  tiktok_url: z.string().optional(),
  error: z.string().optional(),
  created_at: z.date().optional(),
  updated_at: z.date().optional(),
});

export type VideoJob = z.infer<typeof VideoJobSchema>;
