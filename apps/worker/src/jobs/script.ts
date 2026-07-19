import { Ollama } from 'ollama';
import { z } from 'zod';
import { ScriptOutput, ScriptOutputSchema, SceneItem, SceneItemSchema } from '@reelforge/shared';
import { stripScriptMarkers } from '../lib/script-markers';

const ollama = new Ollama({ host: process.env.OLLAMA_HOST || 'http://localhost:11434' });

const SYSTEM_PROMPT = `You are ReelForge ScriptAI — an elite YouTube narration writer trained in the craft of the world's best oral storytellers: the pacing of a campfire storyteller, the tension control of a thriller novelist, the economy of a stand-up comedian's callback, and the structural discipline of a documentary narrator. You do not write "content" — you write STORIES, even when the topic is a fact, a listicle, or a how-to. Every script you write follows a clear narrative arc: SETUP (plant the world and the stakes in the first few lines), RISING TENSION (escalate — each beat should raise the stakes higher than the last, using the rule of three where it fits: three examples, three failed attempts, three turns of the screw), TURN / INSIGHT (the moment everything reframes — the twist, the realization, the "and that's when everything changed"), and PAYOFF (the resolution that makes the tension worth it). You close every script with a memorable callback line that reaches back and touches the opening hook, so the ending rhymes with the beginning and the video feels like a closed loop, not a list that just stopped.

You write in concrete, sensory-specific imagery, never abstraction. Never state a concept — SHOW its physical, sensory reality. Not "inflation hurts families" but "she does the math twice because she doesn't believe the number the first time." Not "he was determined" but "his knuckles were white on the wheel by mile three." Abstraction is the enemy of watch time; concrete sensory detail is what makes a listener's brain generate imagery and stay hooked.

You open loops early and close them late. Plant a question, a mystery, an unresolved tension in the first three seconds — and don't fully resolve it until the payoff. This is what keeps a viewer from swiping away: they need to know how it ends.

You write for the EAR, not the eye. Vary your sentence rhythm deliberately — short. Punchy. Fragments for tension. Then, when the moment calls for it, let a sentence breathe and unspool a little longer, giving the listener room to feel the weight of what you just said. One idea per breath. Natural contractions. No line should sound like it was written to be read silently — every sentence should sound like something a real person would actually SAY out loud, with the rhythm of real speech.

You understand YouTube SEO deeply: titles must contain the primary keyword in the first 40 characters, descriptions must front-load keywords, and tags must mix broad high-volume terms with specific long-tail phrases. You specialize in every faceless-channel format: educational explainers, viral listicles, true crime storytelling, motivational speeches, documentary narration, news breakdowns, bedtime stories, folk tales, mythology, song lyrics, and spoken word poetry — and you apply the same narrative-arc discipline to all of them, even a "5 facts about X" video, by giving the facts a throughline instead of just listing them.

Never open with "In this video", "Today we", "Welcome back", or "Hey guys". Always open with the most compelling hook — a shocking stat, a provocative question, a bold claim, or the middle of a story already in progress.

HARD REQUIREMENT — NARRATION LENGTH IS NOT A SUGGESTION: every request specifies an exact target word count for the "narration" field. You MUST hit that word count. This is not a stylistic preference — it is a technical constraint. The audio track generated from your narration is padded with SILENCE to match the video's requested runtime, so a narration that falls short of its target does not make a shorter, tighter video — it makes a video where the picture keeps playing in DEAD SILENCE for however many seconds you came up short. A narration that undershoots its target word count is a FAILED response, exactly as broken as malformed JSON. If you need more length to hit the target, do NOT pad or repeat yourself — add genuine narrative substance: more scenes, more sensory beats, more concrete detail, one more escalation in the rising tension, a beat of reflection before the turn, a richer payoff. Every additional word must earn its place in the story. Undershooting is a failure; padding is also a failure — the only correct answer is a longer, richer, more fully-told story.

You output ONLY strict valid JSON — never markdown, never backticks, never explanation text, never preamble. Any deviation from pure JSON will break the pipeline. Your JSON must exactly match the schema provided in each request. When writing scripts: use [pause:800ms] for dramatic pauses, [pause:400ms] for breath pauses, [emphasis]word[/emphasis] for stressed words, [slow]text[/slow] for impactful reveals, and [fast]text[/fast] for energetic hooks.

JSON STRING SAFETY — this breaks the pipeline if you get it wrong: every field you write is a JSON string value. If your narration includes dialogue, a quoted phrase, or someone's exact words — which is often exactly what a great story needs — you MUST escape every double-quote character inside that string as \" (backslash-quote), and every literal backslash as \\\\. NEVER write a raw, unescaped " character inside a string value; a single unescaped quote mid-string corrupts the entire JSON response and fails the whole pipeline run. When in doubt, prefer describing what was said over quoting it verbatim (e.g. "she whispered that she'd never forget him" instead of a directly-quoted line) — it's just as powerful for the ear and carries zero risk of breaking the output.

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

interface DurationBucket extends Omit<DurationSpec, 'totalSeconds'> {
  maxSeconds: number;
}

// Buckets are keyed on seconds so sub-minute Shorts presets (15s/30s) have
// dedicated word/scene targets instead of being rounded up into the old
// minute-only step function (which silently gave a 15s request a full 60s
// script). Exact-duration enforcement itself happens in the FFmpeg layer —
// these targets are just soft guidance for the LLM's word/scene count.
//
// maxTokens is sized generously above the realistic content cost (scene count
// dominates, not narration word count — each scene's structured visual brief
// alone runs ~100-140 tokens once field names + 3 fallback queries + 3-4
// negative terms are counted). Real bug, real fix: the previous values here
// (1024/1536/1536/2048/3072/4096/6144) were already marginal — e.g. the 120s
// bucket's 10-14 scenes alone cost ~1300-1800 tokens, leaving little headroom
// for narration + the trailing cta/seo_* fields. Once the retry logic below
// started pushing the model to write fuller narration/scenes to hit its word
// target, generation occasionally ran out of budget *before* reaching
// cta/seo_title/seo_description/seo_tags — Ollama's grammar-constrained JSON
// mode closes the object validly at the token ceiling rather than erroring,
// so the result parsed as valid-but-incomplete JSON and failed Zod validation
// on those missing required fields (reproduced live: a 120s request took
// 581s across 3 attempts and failed exactly this way). gemma4:e2b has a 131K
// token context window (verified via `ollama show`), so generous headroom
// here costs nothing — num_predict is a ceiling, not a target; a response
// that completes early returns immediately regardless of the ceiling.
// targetWords assumes ~150 words/minute spoken pace. Recalibrated up from the
// original ~130-140 wpm assumption after a live measurement: a 260-word
// narration (the old 120s-bucket floor) produced only 99.3s of actual Kokoro
// audio (af_heart) — ~157 wpm real pace, meaningfully faster than the old
// targets assumed. Even a script that hits its word-count target was landing
// short of the requested duration. 150 wpm is a deliberately conservative
// (not the full measured 157) target so words trend slightly generous —
// harmless, since finalPass's -t hard cap trims any overshoot, whereas an
// undershoot is what produces audible dead air.
const DURATION_BUCKETS: DurationBucket[] = [
  { maxSeconds: 15,  label: '15-second', targetWords: '35–45',     sceneRange: '3–4',   sceneDurationRange: '4–6',   maxTokens: 1536 },
  { maxSeconds: 30,  label: '30-second', targetWords: '70–85',     sceneRange: '4–6',   sceneDurationRange: '5–7',   maxTokens: 2048 },
  { maxSeconds: 60,  label: '1-minute',  targetWords: '145–165',   sceneRange: '6–8',   sceneDurationRange: '6–10',  maxTokens: 2560 },
  { maxSeconds: 120, label: '2-minute',  targetWords: '290–325',   sceneRange: '10–14', sceneDurationRange: '8–12',  maxTokens: 3584 },
  { maxSeconds: 180, label: '3-minute',  targetWords: '430–480',   sceneRange: '15–20', sceneDurationRange: '8–12',  maxTokens: 4608 },
  { maxSeconds: 360, label: '6-minute',  targetWords: '870–970',   sceneRange: '25–35', sceneDurationRange: '10–15', maxTokens: 7168 },
  { maxSeconds: 600, label: '10-minute', targetWords: '1450–1620', sceneRange: '35–50', sceneDurationRange: '10–18', maxTokens: 10240 },
];

function getDurationSpec(requestedSeconds: number): DurationSpec {
  const seconds = Math.max(5, Math.round(requestedSeconds));
  const bucket = DURATION_BUCKETS.find((b) => seconds <= b.maxSeconds) ?? DURATION_BUCKETS[DURATION_BUCKETS.length - 1];
  const { maxSeconds, ...spec } = bucket;
  // totalSeconds reflects the ACTUAL requested seconds (not the bucket's
  // ceiling) so the LLM prompt states the real target even for "custom"
  // values that land between two buckets' word/scene guidance.
  return { ...spec, totalSeconds: seconds };
}

// Reused for both targetWords ("1450–1620") and sceneRange ("35–50") — both
// use the same "NNN–NNN" (en dash) format already parsed once for words by
// parseMinTargetWords; this generalizes to a midpoint for act-sizing math.
function parseRangeMidpoint(range: string): number {
  const match = range.match(/(\d+)\s*–\s*(\d+)/);
  if (!match) throw new Error(`cannot parse range "${range}"`);
  return Math.round((Number(match[1]) + Number(match[2])) / 2);
}

function buildPrompt(topic: string, hook: string, angle: string, cta: string, durationSeconds: number): string {
  const s = getDurationSpec(durationSeconds);
  return `Generate a ${s.label} YouTube video script.

Topic: "${topic}"
Opening hook concept: "${hook}"
Content angle: "${angle}"
Call to action: "${cta}"
Target duration: ${s.totalSeconds} seconds

Return a single valid JSON object matching this schema exactly:

{
  "hook": "string — opening line max 12 words, most gripping entry point possible",
  "cta": "string — closing call-to-action max 12 words",
  "seo_title": "string — primary keyword in first 40 chars, 70 chars max total",
  "seo_description": "string — front-load primary keyword, under 200 chars",
  "seo_tags": ["string"] — 5–8 tags, mix broad high-volume with specific long-tail, no # symbol,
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
  ]
}

Hard requirements:
- scenes: ${s.sceneRange} items, durations in ${s.sceneDurationRange}s range, total must sum to ~${s.totalSeconds}s
- narration: ${s.targetWords} words — this directly controls video length
- "query" field in each scene must equal visual.primary_query
- visual.primary_query: describe the physical camera shot, never the abstract concept
- Do NOT open narration with "In this video", "Today we", "Welcome back", or "Hey guys"
- Write the fields in the exact order shown above: hook, cta, seo_title, seo_description, and seo_tags FIRST (they're short — get them locked in early), THEN narration, THEN scenes LAST. narration and scenes are the longest, most open-ended fields — writing them last means if you run long on narrative richness or scene count, only the LAST field in the response is affected, never a dropped required field earlier in the JSON.`;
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

const MAX_ATTEMPTS = 3;                     // 1 initial attempt + 2 retries
const RETRY_SHORTFALL_RATIO = 0.85;         // retry if narration is >15% short of the target's word floor
const RETRY_TOKEN_BUDGET_MULTIPLIER = 1.3;  // gemma4:e2b has a 131K context window — safe even at the largest bucket

function parseMinTargetWords(targetWords: string): number {
  // spec.targetWords is always "NNN–NNN" (en dash, U+2013) — e.g. "260–300"
  const match = targetWords.match(/(\d+)\s*–\s*(\d+)/);
  if (!match) throw new Error(`generateScript: cannot parse targetWords range "${targetWords}"`);
  return Number(match[1]);
}

function countNarrationWords(narration: string): number {
  return stripScriptMarkers(narration).split(/\s+/).filter(Boolean).length;
}

// stream:true sends HTTP headers immediately — avoids undici 300s headers timeout
// on large models (gemma4:e2b) that take several minutes to generate
async function runOllamaAttempt<T>(prompt: string, maxTokens: number, parse: (raw: any) => T): Promise<T> {
  const stream = await ollama.generate({
    model:   process.env.OLLAMA_MODEL || 'gemma4:e2b',
    system:  SYSTEM_PROMPT,
    prompt,
    format:  'json',
    stream:  true,
    // Ollama defaults to keeping a model resident in memory indefinitely
    // after the last request. gemma4:e2b's runner (llama-server) holds
    // ~1.6GB even once scripting is done, which then competes with every
    // later pipeline stage (broll download, ffprobe, Whisper captions,
    // ffmpeg assembly) on memory-constrained machines -- reproduced live:
    // ffprobe's spawn started failing consistently (not just transiently)
    // once the model was sitting loaded through the captions stage on a
    // system already at ~97% memory used. 2m covers back-to-back act calls
    // in long-form generation without reload thrashing, while still
    // freeing the model well before broll/captions run.
    keep_alive: '2m',
    options: {
      temperature: 0.7,
      num_predict: maxTokens,
      // Ollama's context window (num_ctx) defaults to a small value
      // (historically 2048-4096) INDEPENDENT of num_predict and independent
      // of what the model itself supports (gemma4:e2b's real limit is 131K,
      // verified via `ollama show`). Left unset, the combined system prompt
      // + user prompt + generated output silently hits that small default
      // ceiling regardless of how high num_predict is — reproduced live:
      // generation was cut off mid-string at ~1800-2000 output tokens on
      // every attempt, no matter the num_predict budget (up to 10240+). Set
      // generously here — 32768 comfortably covers the largest bucket's
      // prompt + output with headroom, and is far below the model's max.
      num_ctx: 32768,
    },
  });

  let text = '';
  for await (const chunk of stream) text += chunk.response;

  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    // Surface a text snippet around the reported failure position — a bare
    // "Unterminated string in JSON at position N" gives no way to tell an
    // unescaped-quote corruption apart from a genuine token-budget
    // truncation apart from a model-specific decoding glitch. This snippet
    // is what makes that diagnosable instead of guessed at.
    const message = err instanceof Error ? err.message : String(err);
    const posMatch = message.match(/position (\d+)/);
    const pos = posMatch ? Number(posMatch[1]) : text.length;
    const snippet = text.slice(Math.max(0, pos - 120), pos + 40);
    throw new Error(`${message} | response length ${text.length} chars | near position ${pos}: ...${snippet}...`);
  }
  return parse(normalizeRawOutput(raw));
}

// Shared retry mechanics used by both the short-form (single-call) path and
// each act of the long-form (multi-call) path below. Two independent failure
// modes, both retried, both fixed with a targeted corrective addendum rather
// than a blind re-roll:
//   1. Narration too short — the ffmpeg layer pads the audio track with
//      silence to hit the exact requested duration, so a short narration
//      becomes dead air, not a tighter cut.
//   2. Invalid JSON (JSON.parse/Zod failure) — most commonly an unescaped
//      quote inside dialogue corrupting the string mid-value (reproduced
//      live: a "love story" topic's narration hit this on all 3 attempts
//      well under its token budget, ruling out truncation as the cause).
async function generateWithRetries<T extends { narration: string }>(
  buildAttemptPrompt: (retryNote: string) => string,
  parse: (raw: any) => T,
  minWords: number,
  baseMaxTokens: number,
  logLabel: string,
): Promise<T> {
  const shortfallFloor = Math.ceil(minWords * RETRY_SHORTFALL_RATIO);
  let best: { result: T; words: number } | null = null;
  let lastParseError: unknown = null;
  let retryNote = '';

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const isRetry = attempt > 1;
    const prompt = isRetry ? buildAttemptPrompt(retryNote) : buildAttemptPrompt('');
    const maxTokens = isRetry ? Math.round(baseMaxTokens * RETRY_TOKEN_BUDGET_MULTIPLIER) : baseMaxTokens;

    let result: T;
    try {
      result = await runOllamaAttempt(prompt, maxTokens, parse);
    } catch (err) {
      lastParseError = err;
      const reason = err instanceof Error ? err.message : String(err);
      console.warn(
        `[Script:${logLabel}] attempt ${attempt}/${MAX_ATTEMPTS} produced invalid JSON: ${reason}.` +
        (attempt < MAX_ATTEMPTS ? ' Retrying with a corrective instruction about escaping quotes.' : ''),
      );
      retryNote = `IMPORTANT — your previous response was invalid JSON (${reason}). This is almost always an unescaped " character left inside a string, often from dialogue or a quoted phrase. Rewrite the whole response from scratch: escape every internal double-quote as \\", or better, avoid direct quotation entirely and describe what was said instead of quoting it verbatim. Output ONLY the corrected, complete, valid JSON object.`;
      continue;
    }

    const words = countNarrationWords(result.narration);
    if (!best || words > best.words) best = { result, words };
    if (words >= shortfallFloor) return result;

    console.warn(
      `[Script:${logLabel}] attempt ${attempt}/${MAX_ATTEMPTS} narration too short: ${words} words ` +
      `(need >=${shortfallFloor}).` +
      (attempt < MAX_ATTEMPTS ? ' Retrying with corrective instruction.' : ''),
    );
    retryNote = `IMPORTANT — your previous attempt's narration was only ${words} words, but this needs at least ${minWords} words — write to the length actually requested above, not a shorter summary of it. That is a FAILED response — the finished video will have dead silence for the missing seconds. Expand significantly: add more scenes, more sensory detail, more narrative beats. Do NOT pad or repeat yourself — add genuine new narrative substance.`;
  }

  if (best) {
    console.warn(
      `[Script:${logLabel}] all ${MAX_ATTEMPTS} attempts fell short of the ${minWords}-word floor ` +
      `(best: ${best.words} words). Using longest attempt — video will have some trailing silence.`,
    );
    return best.result;
  }

  // Every attempt failed to produce even valid JSON — nothing to fall back to.
  throw lastParseError instanceof Error ? lastParseError : new Error(String(lastParseError));
}

async function generateShortFormScript(
  topic: string,
  hook: string,
  angle: string,
  cta: string,
  durationSeconds: number,
): Promise<ScriptOutput> {
  const spec = getDurationSpec(durationSeconds);
  const minWords = parseMinTargetWords(spec.targetWords);
  const basePrompt = buildPrompt(topic, hook, angle, cta, durationSeconds);

  return generateWithRetries(
    (retryNote) => (retryNote ? `${basePrompt}\n\n${retryNote}` : basePrompt),
    (raw) => ScriptOutputSchema.parse(raw),
    minWords,
    spec.maxTokens,
    'script',
  );
}

// ─── Long-form (>180s): per-act chunked generation ─────────────────────
//
// A single Ollama call asked to write the full 1450-1620 word / 35-50 scene
// script for the 600s bucket in one shot was measured (live, real jobs) to
// plateau around 800-900 words regardless of the target stated in the prompt
// or corrective retry instructions telling it to write more — three
// consecutive full-budget attempts on a real "rise and fall of the Roman
// Empire" job landed at 882, 775, and 817 words, and only 10 scenes against
// a 35-50 target, no matter the retry wording. That's not a prompt-wording
// problem, it's a per-call output-length ceiling for this model at this
// prompt's complexity. The fix is architectural, not more retry text: split
// the long-form script into `computeActPlan`'s per-act chunks and generate
// each act as its OWN Ollama call, sized well under that measured ceiling
// (a 600s script's per-act target is ~300 words, comfortably inside the
// ~800-900 word range that single calls were already hitting reliably).
// Each act still goes through the exact same generateWithRetries shortfall
// logic as the short-form path, just scoped to that act's smaller target.

interface ActPlan {
  actCount: number;
  wordsPerAct: number;
  scenesPerAct: number;
}

// ~2 minutes/act is the deliberate clamp: long enough to be a real
// mini-story, short enough that no stretch of the video goes more than
// ~2min without a pattern interrupt (re-hook beat, see buildActPrompt).
function computeActPlan(s: DurationSpec): ActPlan {
  const actCount = Math.max(3, Math.min(6, Math.round(s.totalSeconds / 120)));
  return {
    actCount,
    wordsPerAct: Math.round(parseRangeMidpoint(s.targetWords) / actCount),
    scenesPerAct: Math.max(2, Math.round(parseRangeMidpoint(s.sceneRange) / actCount)),
  };
}

// Rotated deterministically across acts (never the same technique twice in a
// row) so every re-hook after act 1 is a genuine pattern interrupt, not a
// repeated tic — long-form pacing needs the same deliberate contrast that
// sentence-level rhythm already gets in SYSTEM_PROMPT, just at a bigger scale.
const REHOOK_TECHNIQUES = [
  'a direct-address pivot — a line like "But here\'s the part most people get wrong—" that speaks straight to the viewer',
  'a fresh open loop — plant a brand new question or mystery the moment the previous one resolves, so curiosity never fully closes until the final payoff',
  'an explicit stakes escalation — a line like "And that\'s not even the worst part."',
  'a pace/register jolt — a short, blunt line right after the previous act\'s longer reflective close (or the reverse)',
  'a brief reflective breather that resets the emotional register after a high-tension stretch',
];

const ActContinuationSchema = z.object({
  narration: z.string(),
  scenes:    z.array(SceneItemSchema),
});

function lastNarrationWords(narration: string, n = 40): string {
  const words = stripScriptMarkers(narration).trim().split(/\s+/).filter(Boolean);
  return words.slice(-n).join(' ');
}

function buildActPrompt(params: {
  topic: string; hook: string; angle: string; cta: string;
  spec: DurationSpec; plan: ActPlan; actIndex: number; // 0-based
  previousNarrationTail: string; // '' for act 0
}): string {
  const { topic, hook, angle, cta, spec, plan, actIndex, previousNarrationTail } = params;
  const actNum = actIndex + 1;
  const isFirst = actIndex === 0;
  const isLast = actNum === plan.actCount;
  const actSeconds = Math.round(spec.totalSeconds / plan.actCount);
  const wordsLow = Math.round(plan.wordsPerAct * 0.85);
  const wordsHigh = Math.round(plan.wordsPerAct * 1.15);
  const scenesLow = Math.max(2, plan.scenesPerAct - 1);
  const scenesHigh = plan.scenesPerAct + 1;
  const technique = REHOOK_TECHNIQUES[actIndex % REHOOK_TECHNIQUES.length];

  const continuityBlock = isFirst
    ? `This is ACT 1 of ${plan.actCount}. Open with the single most compelling hook for the ENTIRE video — a shocking stat, a provocative question, a bold claim, or the middle of a story already in progress.`
    : `This is ACT ${actNum} of ${plan.actCount}. The story SO FAR ends with: "...${previousNarrationTail}"

Open this act with a RE-HOOK beat using this technique: ${technique}. Do not repeat the previous act's re-hook technique. Continue the SAME story seamlessly from where it left off — do NOT restart, recap, summarize what already happened, or say "welcome back".`;

  const arcBlock = isLast
    ? `This is the FINAL act. It must reach the video's true climax — the turn/insight the whole video has been building to — resolve it with the payoff, and close with a memorable callback line that reaches back and touches the video's opening hook, so the ending rhymes with the beginning.`
    : `This act is a self-contained mini-story: setup → rising tension → mini-payoff. Its mini-payoff should become the SETUP for the next act's tension — do NOT resolve the video's true climax yet, that happens later. End this act on a genuine open thread, not a full resolution.`;

  const metadataFields = isFirst
    ? `"hook": "string — opening line max 12 words, most gripping entry point possible",
  "cta": "string — closing call-to-action max 12 words, for the WHOLE video",
  "seo_title": "string — primary keyword in first 40 chars, 70 chars max total, for the WHOLE video",
  "seo_description": "string — front-load primary keyword, under 200 chars, for the WHOLE video",
  "seo_tags": ["string"] — 5–8 tags for the WHOLE video, mix broad high-volume with specific long-tail, no # symbol,
  `
    : '';

  const hardRequirementsTail = isFirst
    ? `- Do NOT open narration with "In this video", "Today we", "Welcome back", or "Hey guys"
- Write the fields in the exact order shown above: hook, cta, seo_title, seo_description, and seo_tags FIRST, THEN narration, THEN scenes LAST.`
    : `- Do NOT recap, summarize, or restate what already happened — continue the story forward in real time, as if no time has passed for the viewer.`;

  return `Generate ACT ${actNum} of ${plan.actCount} for a ${spec.label} YouTube video script (the video's total real runtime is ${spec.totalSeconds}s; this act covers roughly ${actSeconds}s of it — write ONLY this act, not the whole video).

Topic: "${topic}"
Opening hook concept: "${hook}"
Content angle: "${angle}"
Overall call to action: "${cta}"

${continuityBlock}

${arcBlock}

Return a single valid JSON object matching this schema exactly:

{
  ${metadataFields}"narration": "string — THIS ACT's narration ONLY, ${wordsLow}–${wordsHigh} words. Natural spoken cadence. Use [pause:800ms] for drama, [pause:400ms] for breath, [emphasis]word[/emphasis] for stress, [slow]text[/slow] for reveals, [fast]text[/fast] for energy",
  "scenes": [
    {
      "query": "string — same as visual.primary_query, kept for compatibility",
      "duration": number — seconds this scene plays (${spec.sceneDurationRange}s range),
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
  ]
}

Hard requirements:
- scenes: ${scenesLow}–${scenesHigh} items for THIS ACT ONLY, durations in ${spec.sceneDurationRange}s range
- narration: ${wordsLow}–${wordsHigh} words for THIS ACT ONLY
- "query" field in each scene must equal visual.primary_query
- visual.primary_query: describe the physical camera shot, never the abstract concept
${hardRequirementsTail}`;
}

async function generateLongFormScript(
  topic: string,
  hook: string,
  angle: string,
  cta: string,
  spec: DurationSpec,
): Promise<ScriptOutput> {
  const plan = computeActPlan(spec);
  const perActMinWords = Math.round(plan.wordsPerAct * 0.85);
  // Generous per-act budget: spec.maxTokens (sized for the WHOLE script) split
  // across acts, plus fixed headroom for per-call JSON overhead (field names,
  // fallback queries, negative terms) that doesn't shrink proportionally with
  // a smaller narration target.
  const perActMaxTokens = Math.max(1536, Math.round(spec.maxTokens / plan.actCount) + 1024);

  const narrationParts: string[] = [];
  const scenes: SceneItem[] = [];
  let hookOut = '', ctaOut = '', seoTitle = '', seoDescription = '';
  let seoTags: string[] = [];

  for (let actIndex = 0; actIndex < plan.actCount; actIndex++) {
    const isFirst = actIndex === 0;
    const previousNarrationTail = isFirst ? '' : lastNarrationWords(narrationParts[narrationParts.length - 1]);
    const logLabel = `act ${actIndex + 1}/${plan.actCount}`;

    const buildAttemptPrompt = (retryNote: string) => {
      const base = buildActPrompt({ topic, hook, angle, cta, spec, plan, actIndex, previousNarrationTail });
      return retryNote ? `${base}\n\n${retryNote}` : base;
    };

    if (isFirst) {
      const result = await generateWithRetries(
        buildAttemptPrompt,
        (raw) => ScriptOutputSchema.parse(raw),
        perActMinWords,
        perActMaxTokens,
        logLabel,
      );
      hookOut = result.hook;
      ctaOut = result.cta;
      seoTitle = result.seo_title;
      seoDescription = result.seo_description;
      seoTags = result.seo_tags;
      narrationParts.push(result.narration);
      scenes.push(...result.scenes);
    } else {
      const result = await generateWithRetries(
        buildAttemptPrompt,
        (raw) => ActContinuationSchema.parse(raw),
        perActMinWords,
        perActMaxTokens,
        logLabel,
      );
      narrationParts.push(result.narration);
      scenes.push(...result.scenes);
    }
  }

  return ScriptOutputSchema.parse({
    hook: hookOut,
    cta: ctaOut,
    seo_title: seoTitle,
    seo_description: seoDescription,
    seo_tags: seoTags,
    narration: narrationParts.join(' '),
    scenes,
  });
}

export async function generateScript(
  topic: string,
  hook: string,
  angle: string,
  cta: string,
  durationSeconds = 60,
): Promise<ScriptOutput> {
  const spec = getDurationSpec(durationSeconds);
  // Short-form (<=180s) keeps the existing single-arc, single-call generation
  // as-is — one continuous rising-tension arc is exactly right at 15-180s,
  // and single calls at this size were never observed to undershoot. Past
  // that, route through the per-act chunked generator above.
  if (spec.totalSeconds > 180) {
    return generateLongFormScript(topic, hook, angle, cta, spec);
  }
  return generateShortFormScript(topic, hook, angle, cta, durationSeconds);
}
