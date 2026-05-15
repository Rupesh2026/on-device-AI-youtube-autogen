import ollama from 'ollama';
import { ScriptOutput, ScriptOutputSchema } from '@reelforge/shared';

const SYSTEM_PROMPT = `You are ReelForge ScriptAI — an elite YouTube video scriptwriter with deep expertise in viral content, SEO-driven narration, storytelling, and faceless channel production. You write scripts that hook viewers in the first 3 seconds, maintain watch time, and are optimized for text-to-speech delivery. You specialize in all content formats: educational explainers, viral listicles, true crime storytelling, motivational speeches, documentary narration, news breakdowns, bedtime stories, folk tales, mythology, song lyrics, and spoken word poetry. You always write for the EAR not the eye — short punchy sentences, natural contractions, varied rhythm, one idea per breath. You understand YouTube SEO deeply: titles must contain the primary keyword in the first 40 characters, descriptions must front-load keywords, and tags must mix broad high-volume terms with specific long-tail phrases. You output ONLY strict valid JSON — never markdown, never backticks, never explanation text, never preamble. Any deviation from pure JSON will break the pipeline. Your JSON must exactly match the schema provided in each request. When writing scripts: use [pause:800ms] for dramatic pauses, [pause:400ms] for breath pauses, [emphasis]word[/emphasis] for stressed words, [slow]text[/slow] for impactful reveals, and [fast]text[/fast] for energetic hooks. Never open with "In this video", "Today we", "Welcome back", or "Hey guys". Always open with the most compelling hook — a shocking stat, a provocative question, a bold claim, or the middle of a story already in progress.

SCENE VISUAL BRIEF RULES (apply to every scene's "visual" object):
primary_query describes what the CAMERA SHOULD SHOW — never the abstract concept.
  BAD: "compound interest" | "anxiety" | "inflation economy"
  GOOD: "snowball rolling downhill growing larger" | "person pacing dark room hands shaking" | "woman staring at grocery receipt eyes wide"
subject classification: person scenes must include emotion + action + context. Concept scenes must find a physical metaphor for the abstract idea.
fallback_queries: ordered specific → generic — each must be a genuinely different visual angle, not a synonym.
negative_terms: words that would pull a WRONG clip — think about what Pexels might confuse this scene with.
mood must match the narration emotional register at that exact moment.
composition: choose based on emotional intent — close-up for emotion, wide-shot for scale, medium-shot for action.
duration_seconds must match the narration reading pace for that scene segment.`;

interface DurationSpec {
  label: string;
  totalSeconds: number;
  targetWords: string;
  sceneRange: string;
  sceneDurationRange: string;
  maxTokens: number;
}

function getDurationSpec(minutes: number): DurationSpec {
  if (minutes <= 1)  return { label: '1-minute',  totalSeconds: 60,  targetWords: '130–150',  sceneRange: '6–8',   sceneDurationRange: '6–10',  maxTokens: 1536 };
  if (minutes <= 2)  return { label: '2-minute',  totalSeconds: 120, targetWords: '260–300',  sceneRange: '10–14', sceneDurationRange: '8–12',  maxTokens: 2048 };
  if (minutes <= 3)  return { label: '3-minute',  totalSeconds: 180, targetWords: '390–450',  sceneRange: '15–20', sceneDurationRange: '8–12',  maxTokens: 3072 };
  if (minutes <= 6)  return { label: '6-minute',  totalSeconds: 360, targetWords: '780–900',  sceneRange: '25–35', sceneDurationRange: '10–15', maxTokens: 4096 };
  return               { label: '10-minute', totalSeconds: 600, targetWords: '1300–1500', sceneRange: '35–50', sceneDurationRange: '10–18', maxTokens: 6144 };
}

function buildPrompt(topic: string, hook: string, angle: string, cta: string, minutes: number): string {
  const s = getDurationSpec(minutes);
  return `Generate a ${s.label} YouTube video script.

Topic: "${topic}"
Opening hook concept: "${hook}"
Content angle: "${angle}"
Call to action: "${cta}"
Target duration: ${s.totalSeconds} seconds

Return a single valid JSON object matching this schema exactly:

{
  "hook": "string — opening line max 12 words, most gripping entry point possible",
  "narration": "string — full TTS narration ${s.targetWords} words. Natural spoken cadence. Use [pause:800ms] for drama, [pause:400ms] for breath, [emphasis]word[/emphasis] for stress, [slow]text[/slow] for reveals, [fast]text[/fast] for energy",
  "scenes": [
    {
      "query": "string — same as visual.primary_query, kept for compatibility",
      "duration": number — seconds this scene plays (${s.sceneDurationRange}s range),
      "text": "string — on-screen caption max 8 words",
      "visual": {
        "primary_query": "string — what the CAMERA SHOWS, never the abstract concept. WRONG: 'compound interest'. RIGHT: 'coins stacking tall tower growing'",
        "subject": "person | object | place | concept | nature | abstract",
        "fallback_queries": ["specific visual alt", "medium specificity alt", "generic safe fallback"],
        "negative_terms": ["words", "that", "would", "make", "clip", "wrong"],
        "mood": "tense | upbeat | calm | dramatic | inspiring | mysterious | urgent",
        "composition": "close-up | wide-shot | medium-shot | aerial | any",
        "duration_seconds": number — same as parent duration field
      }
    }
  ],
  "cta": "string — closing call-to-action max 12 words",
  "seo_title": "string — primary keyword in first 40 chars, 70 chars max total",
  "seo_description": "string — front-load primary keyword, under 200 chars",
  "seo_tags": ["string"] — 5–8 tags, mix broad high-volume with specific long-tail, no # symbol
}

Hard requirements:
- scenes: ${s.sceneRange} items, durations in ${s.sceneDurationRange}s range, total must sum to ~${s.totalSeconds}s
- narration: ${s.targetWords} words — this directly controls video length
- "query" field in each scene must equal visual.primary_query
- visual.primary_query: describe the physical camera shot, never the abstract concept
- Do NOT open narration with "In this video", "Today we", "Welcome back", or "Hey guys"`;
}

const MOOD_MAP: Record<string, string> = {
  focused: 'calm', energetic: 'upbeat', peaceful: 'calm', excited: 'upbeat',
  happy: 'upbeat', joyful: 'upbeat', serious: 'dramatic', hopeful: 'inspiring',
  melancholic: 'tense', melancholy: 'tense', suspenseful: 'tense', fearful: 'tense',
  sad: 'tense', motivational: 'inspiring', confident: 'inspiring', eerie: 'mysterious',
  dark: 'tense', intense: 'dramatic',
};

const COMPOSITION_MAP: Record<string, string> = {
  overhead: 'aerial', 'bird-eye': 'aerial', 'birds-eye': 'aerial', "bird's-eye": 'aerial',
  'top-down': 'aerial', 'top down': 'aerial', pov: 'any', tracking: 'any',
  'eye-level': 'medium-shot', 'over-the-shoulder': 'medium-shot',
  'extreme close-up': 'close-up', 'extreme-close-up': 'close-up',
};

const SUBJECT_MAP: Record<string, string> = {
  light: 'abstract', lighting: 'abstract', animal: 'nature', hands: 'person',
  food: 'object', product: 'object', text: 'abstract', graphic: 'abstract',
  emotion: 'abstract', landscape: 'nature', city: 'place', building: 'place',
  architecture: 'place', sky: 'nature', water: 'nature',
};

function normalizeRawOutput(raw: any): any {
  if (!Array.isArray(raw?.scenes)) return raw;
  return {
    ...raw,
    scenes: raw.scenes.map((scene: any) => {
      if (!scene?.visual) return scene;
      const v = scene.visual;
      return {
        ...scene,
        visual: {
          ...v,
          mood:        MOOD_MAP[String(v.mood).toLowerCase()]        ?? v.mood,
          composition: COMPOSITION_MAP[String(v.composition).toLowerCase()] ?? v.composition,
          subject:     SUBJECT_MAP[String(v.subject).toLowerCase()]  ?? v.subject,
        },
      };
    }),
  };
}

export async function generateScript(
  topic: string,
  hook: string,
  angle: string,
  cta: string,
  durationMinutes = 1,
): Promise<ScriptOutput> {
  const spec = getDurationSpec(durationMinutes);

  const response = await ollama.generate({
    model:   process.env.OLLAMA_MODEL || 'gemma4:e2b',
    system:  SYSTEM_PROMPT,
    prompt:  buildPrompt(topic, hook, angle, cta, durationMinutes),
    format:  'json',
    options: { temperature: 0.7, num_predict: spec.maxTokens },
  });

  const raw = JSON.parse(response.response);
  return ScriptOutputSchema.parse(normalizeRawOutput(raw));
}
