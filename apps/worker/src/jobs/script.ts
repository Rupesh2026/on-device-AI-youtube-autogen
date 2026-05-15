import ollama from 'ollama';
import { ScriptOutput, ScriptOutputSchema } from '@reelforge/shared';

function buildPrompt(topic: string, hook: string, angle: string, cta: string): string {
  return `You are an expert viral short-form video creator for YouTube Shorts, TikTok, and Instagram Reels.

Create a complete 60-second video script about: "${topic}"
Hook to open with: "${hook}"
Content angle: "${angle}"
Call to action: "${cta}"

Return ONLY a valid JSON object with this exact structure (no markdown, no explanation):
{
  "hook": "One punchy attention-grabbing opening sentence under 10 words",
  "narration": "The complete narration script for text-to-speech. Natural conversational tone. Should take about 55-65 seconds to read aloud.",
  "scenes": [
    {
      "query": "pexels video search query (3-5 descriptive words for the visual)",
      "duration": 8,
      "text": "Short on-screen caption text for this scene"
    }
  ],
  "cta": "One clear call-to-action sentence",
  "seo_title": "Video title with main keyword (under 70 characters)",
  "seo_description": "Short video description with keywords (under 200 characters)",
  "seo_tags": ["tag1", "tag2", "tag3", "tag4", "tag5"]
}

Requirements:
- scenes: 6 to 8 items, each 6-12 seconds, total duration ~60s
- scene queries: specific and visual (e.g., "person meditating sunrise" not just "meditation")
- narration: engaging, not formal, like talking to a friend
- seo_tags: 5-8 relevant topics without the # symbol`;
}

export async function generateScript(
  topic: string,
  hook: string,
  angle: string,
  cta: string
): Promise<ScriptOutput> {
  const response = await ollama.generate({
    model: process.env.OLLAMA_MODEL || 'gemma3',
    prompt: buildPrompt(topic, hook, angle, cta),
    format: 'json',
    options: { temperature: 0.7, num_predict: 1024 },
  });

  const raw = JSON.parse(response.response);
  return ScriptOutputSchema.parse(raw);
}
