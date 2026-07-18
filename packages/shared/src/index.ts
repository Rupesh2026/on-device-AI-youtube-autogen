import { z } from 'zod';

export const JobStatusSchema = z.enum([
  'pending',
  'scripting',
  'fetching_broll',
  'fetching_music',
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

export const VisualBriefSchema = z.object({
  primary_query:    z.string(),
  subject:          z.enum(['person', 'object', 'place', 'concept', 'nature', 'abstract']).catch('abstract'),
  fallback_queries: z.array(z.string()),
  negative_terms:   z.array(z.string()),
  mood:             z.enum(['tense', 'upbeat', 'calm', 'dramatic', 'inspiring', 'mysterious', 'urgent']).catch('calm'),
  composition:      z.enum(['close-up', 'wide-shot', 'medium-shot', 'aerial', 'any']).catch('any'),
  duration_seconds: z.number(),
});
export type VisualBrief = z.infer<typeof VisualBriefSchema>;

export const SceneItemSchema = z.object({
  query:    z.string(),
  duration: z.number(),
  text:     z.string(),
  visual:   VisualBriefSchema.optional(),
});
export type SceneItem = z.infer<typeof SceneItemSchema>;

export const ScriptOutputSchema = z.object({
  hook:            z.string(),
  narration:       z.string(),
  scenes:          z.array(SceneItemSchema),
  cta:             z.string(),
  seo_title:       z.string(),
  seo_description: z.string(),
  seo_tags:        z.array(z.string()),
});
export type ScriptOutput = z.infer<typeof ScriptOutputSchema>;

export const VideoJobSchema = z.object({
  id:               z.string().uuid(),
  user_id:          z.string(),
  status:           JobStatusSchema,
  topic:            z.string(),
  duration_minutes: z.number().int().positive().optional(),
  duration_seconds:       z.number().int().positive().optional(),
  transition_type:        z.enum(['cut', 'crossfade', 'slide']).optional(),
  transition_duration_ms: z.number().int().positive().optional(),
  caption_style:          z.enum(['clean_white', 'bold_yellow', 'bold_box']).optional(),
  music_enabled:          z.boolean().optional(),
  script:           z.string().optional(),
  script_json:      ScriptOutputSchema.optional(),
  audio_url:        z.string().optional(),
  captions_srt:     z.string().optional(),
  shorts_url:       z.string().optional(),
  youtube_url:      z.string().optional(),
  reels_url:        z.string().optional(),
  tiktok_url:       z.string().optional(),
  error:            z.string().optional(),
  created_at:       z.date().optional(),
  updated_at:       z.date().optional(),
});
export type VideoJob = z.infer<typeof VideoJobSchema>;
