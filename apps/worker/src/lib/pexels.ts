import axios from 'axios';
import fs from 'fs/promises';
import { createWriteStream } from 'fs';
import { pipeline } from 'stream/promises';
import path from 'path';
import { SceneItem, VisualBrief } from '@reelforge/shared';

const PEXELS_BASE = 'https://api.pexels.com/videos';

// ─── Pexels types ─────────────────────────────────────────────────────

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

// ─── Concept → visual mappings ─────────────────────────────────────────
// Covers the most common abstract topics in viral content so Gemma
// doesn't have to hallucinate a search query for invisible concepts.

const CONCEPT_VISUALS: Record<string, string[]> = {
  // Finance
  'compound interest':    ['snowball rolling downhill growing larger', 'coins stacking tall tower', 'plant growing time lapse money'],
  'inflation':            ['grocery store rising price tag', 'empty wallet woman supermarket', 'dollar bill shrinking purchasing power'],
  'debt':                 ['person drowning paperwork bills desk', 'credit card scissors cut close up', 'heavy weight shoulders person struggling'],
  'passive income':       ['money falling person sleeping bed', 'laptop earnings notification screen', 'beach person laptop passive work'],
  'stock market crash':   ['red graph declining screen trader', 'trader head in hands desk screens', 'falling red numbers financial screen'],
  'stock market':         ['stock market green red candles chart', 'trader watching multiple screens', 'wall street busy trading floor'],
  'investment':           ['person reviewing portfolio laptop', 'coins plant growing concept', 'financial advisor meeting client desk'],
  'savings':              ['piggy bank coins jar filling', 'person counting money table', 'bank savings account phone app'],
  'bankruptcy':           ['empty office desks chairs', 'closed store sign window', 'person head down defeated table'],
  // Psychology
  'anxiety':              ['person pacing dark room nervous', 'hands shaking coffee cup close up', 'person staring ceiling sleepless night'],
  'confidence':           ['person standing tall city crowd', 'walking fast purpose city street', 'strong posture mirror reflection gym'],
  'procrastination':      ['person scrolling phone distracted work desk', 'clock ticking empty notebook pen', 'person staring window daydream thinking'],
  'loss aversion':        ['hand pulling back money hesitant', 'person two doors hesitate choosing', 'reluctant decision crossroads sign'],
  'addiction':            ['person checking phone repeatedly compulsive', 'close up hand reaching substance', 'person isolated dark room screen glow'],
  'depression':           ['person sitting alone dark room window', 'grey rainy window melancholy', 'person bed covers pulled over head'],
  'motivation':           ['runner starting line determination focus', 'person writing goals whiteboard energy', 'alarm clock dark morning determined person'],
  // Health
  'metabolism':           ['running exercise energy sweat gym', 'healthy food meal prep colorful', 'body transformation workout before after'],
  'inflammation':         ['ice pack injury joint swollen', 'red irritated skin close up macro', 'person wincing pain joint close up'],
  'sleep':                ['person sleeping peaceful bedroom night', 'alarm clock dark bedroom morning', 'brain sleep waves dark room'],
  'gut health':           ['healthy food smoothie vegetables fresh', 'person stomach hands holding', 'probiotic food fermented colorful bowl'],
  // Success / Motivation
  'failure':              ['person falling stumbling getting back up', 'broken pieces rebuilding hands', 'stormy weather clearing sunrise hope'],
  'success':              ['person mountain top sunrise arms wide', 'finish line crossing winner celebration', 'goal checklist pen checking completion'],
  'discipline':           ['5am alarm clock dark early morning', 'person gym empty early morning workout', 'cold shower determination person disciplined'],
  'hustle':               ['person working late night laptop glow', 'city commute busy morning rush', 'multiple screens coding working hard'],
  'leadership':           ['person speaking crowd podium confident', 'team meeting whiteboard collaborative', 'person guiding group forward direction'],
  // Relationships
  'loneliness':           ['person alone park bench autumn', 'empty chair table single coffee', 'crowded room isolated person alone'],
  'friendship':           ['friends laughing outdoors genuine joy', 'people hugging reunion emotional', 'group friends walking sunset'],
  'breakup':              ['person sad window raining alone', 'deleted contact phone screen', 'empty seat restaurant table sad'],
  // Technology
  'artificial intelligence': ['robot hand human hand touching', 'glowing neural network visualization', 'AI screen code matrix digital'],
  'social media':         ['person scrolling phone thumb close up', 'notification bell ringing screen', 'social media likes dopamine phone'],
  'privacy':              ['security camera surveillance street', 'person covering camera laptop tape', 'data lock shield cybersecurity'],
  // Nature / Environment
  'climate change':       ['glacier melting water rising', 'dried cracked earth heatwave drought', 'factory smoke pollution sky contrast'],
  'deforestation':        ['forest cutting trees stumps', 'amazon rainforest aerial disappearing', 'chainsaw tree falling forest'],
};

function resolveConceptToVisual(query: string): string[] {
  const lower = query.toLowerCase();
  for (const [concept, visuals] of Object.entries(CONCEPT_VISUALS)) {
    if (lower.includes(concept)) return visuals;
  }
  return [];
}

// ─── Query chain builder ───────────────────────────────────────────────
// Builds 6–8 ordered queries from most specific to most generic.
// Tries Gemma's output first, concept library second, mood last.

export function buildQueryChain(brief: VisualBrief, niche: string): string[] {
  const chain: string[] = [];

  // 1. Gemma's primary (most specific, camera-shot level)
  chain.push(brief.primary_query);

  // 2. Gemma's fallbacks (already ordered specific→generic)
  chain.push(...brief.fallback_queries);

  // 3. Concept library (battle-tested, abstract→concrete mappings)
  const conceptMappings = resolveConceptToVisual(brief.primary_query);
  chain.push(...conceptMappings.slice(0, 2));

  // 4. Composition-aware generic based on subject + composition
  if (brief.subject === 'person') {
    if (brief.composition === 'close-up') {
      chain.push(`close up face ${brief.mood} emotion person`);
    } else if (brief.composition === 'wide-shot') {
      chain.push(`person wide shot ${brief.mood} cinematic`);
    } else {
      chain.push(`person ${brief.mood} real life candid`);
    }
  } else if (brief.subject === 'nature') {
    chain.push(`nature ${brief.mood} cinematic slow motion`);
  } else if (brief.subject === 'place') {
    chain.push(`${brief.composition === 'aerial' ? 'aerial drone' : 'establishing'} shot location ${brief.mood}`);
  }

  // 5. Mood-based safe fallback
  const moodFallbacks: Record<string, string> = {
    tense:      'tense dramatic dark cinematic background',
    upbeat:     'bright happy energetic people smiling',
    calm:       'peaceful nature calm water serene',
    dramatic:   'dramatic cinematic sky clouds epic',
    inspiring:  'sunrise mountain inspirational achievement',
    mysterious: 'dark mysterious fog shadows abstract',
    urgent:     'fast movement city rushing people motion blur',
  };
  chain.push(moodFallbacks[brief.mood] ?? 'cinematic background abstract');

  // 6. Pure niche fallback (always resolves to something)
  chain.push(niche);

  // Deduplicate while preserving order
  return [...new Set(chain)];
}

// ─── Pexels helpers ────────────────────────────────────────────────────

function pickBestFile(files: PexelsVideoFile[], portrait: boolean): PexelsVideoFile | null {
  const mp4 = files.filter(f => f.file_type === 'video/mp4');
  if (!mp4.length) return null;

  if (portrait) {
    // Prefer true portrait (9:16) at HD quality
    const tall = mp4
      .filter(f => f.height > f.width && f.height >= 720)
      .sort((a, b) => b.height - a.height);
    if (tall.length) return tall[0];
    // Fall back to landscape HD and let FFmpeg crop
    const hd = mp4.filter(f => f.quality === 'hd' || f.quality === 'uhd');
    return hd.length ? hd[0] : mp4[0];
  }

  const hd = mp4.filter(f => f.quality === 'hd' || f.quality === 'uhd');
  return hd.length ? hd[0] : mp4[0];
}

async function downloadFile(url: string, destPath: string): Promise<void> {
  const response = await axios.get(url, { responseType: 'stream' });
  await pipeline(response.data, createWriteStream(destPath));
}

const PEXELS_429_BACKOFF_MS = 1500;
const PEXELS_429_MAX_BACKOFF_MS = 4000;

function isRateLimited(err: unknown): boolean {
  return axios.isAxiosError(err) && err.response?.status === 429;
}

function backoffMsFor(err: unknown): number {
  if (axios.isAxiosError(err)) {
    const retryAfter = Number(err.response?.headers?.['retry-after']);
    if (Number.isFinite(retryAfter) && retryAfter > 0) {
      return Math.min(retryAfter * 1000, PEXELS_429_MAX_BACKOFF_MS);
    }
  }
  return PEXELS_429_BACKOFF_MS;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// One search request, with exactly one bounded backoff+retry on 429 — never
// open-ended. At 35-50 scenes a job can issue 300-400+ Pexels calls with no
// prior rate-limit handling at all; this smooths over short bursts without
// turning a sustained rate limit into a long blocking wait (see the
// "genuine quota exhaustion" note on tryQueryChain's catch below).
async function pexelsGet(
  params: Record<string, string | number>,
  apiKey: string,
): Promise<PexelsVideo[]> {
  try {
    const { data } = await axios.get<PexelsSearchResponse>(`${PEXELS_BASE}/search`, {
      params, headers: { Authorization: apiKey },
    });
    return data.videos;
  } catch (err) {
    if (!isRateLimited(err)) throw err;
    const wait = backoffMsFor(err);
    console.warn(`[Pexels] 429 rate limited on "${params.query}" — backing off ${wait}ms then retrying once`);
    await sleep(wait);
    const { data } = await axios.get<PexelsSearchResponse>(`${PEXELS_BASE}/search`, {
      params, headers: { Authorization: apiKey },
    });
    return data.videos; // if this ALSO 429s, it throws naturally — caller sees it as still-rate-limited
  }
}

async function searchPexels(
  query: string,
  portrait: boolean,
  apiKey: string,
  perPage = 15,
): Promise<PexelsVideo[]> {
  const orientation = portrait ? 'portrait' : 'landscape';
  try {
    const videos = await pexelsGet({ query, per_page: perPage, orientation }, apiKey);
    if (videos.length) return videos;
  } catch (err) {
    // Still 429 after the one bounded retry inside pexelsGet — retrying
    // immediately into an active rate limit with a THIRD request (the
    // no-orientation fallback below) is pointless and just burns more of
    // the same rate-limit budget. Surface it distinctly instead.
    if (isRateLimited(err)) throw err;
    // any other error (network blip, orientation filter causing an odd
    // response, etc.) — retry without the orientation filter, unchanged
  }
  return pexelsGet({ query, per_page: perPage }, apiKey);
}

// Walk through the query chain until we find an unused clip
async function tryQueryChain(
  queries: string[],
  portrait: boolean,
  apiKey: string,
  usedIds: Set<number>,
): Promise<{ video: PexelsVideo; file: PexelsVideoFile; usedQuery: string } | null> {
  for (const query of queries) {
    let videos: PexelsVideo[];
    try {
      videos = await searchPexels(query, portrait, apiKey);
    } catch (err) {
      // Distinguishing rate-limiting from other failures in the log matters
      // at scale: scattered "rate limited" warnings across a long job are
      // expected and self-heal via the backoff above; a long RUN of
      // consecutive ones means the free-tier hourly quota is genuinely
      // exhausted (no backoff fixes that — it needs a paid tier or fewer
      // queries/scene, not more retries).
      console.warn(`[Pexels] ${isRateLimited(err) ? 'rate limited (429)' : 'search failed'} for "${query}", trying next`);
      continue;
    }

    for (const video of videos) {
      if (usedIds.has(video.id)) continue;
      const file = pickBestFile(video.video_files, portrait);
      if (file) return { video, file, usedQuery: query };
    }
  }
  return null;
}

// ─── Public API ────────────────────────────────────────────────────────

export async function fetchBroll(
  jobId: string,
  scenes: SceneItem[],
  tempDir: string,
  niche = 'lifestyle',
  portrait = true,
): Promise<string[]> {
  const apiKey = process.env.PEXELS_API_KEY;
  if (!apiKey) throw new Error('PEXELS_API_KEY is not set');

  await fs.mkdir(tempDir, { recursive: true });

  const clipPaths: string[] = [];
  const usedIds = new Set<number>(); // prevent the same stock clip appearing twice

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    const destPath = path.join(tempDir, `broll_${jobId}_${i}.mp4`);

    // Build query chain: prefer visual brief, fall back to legacy query string
    let queries: string[];
    if (scene.visual) {
      queries = buildQueryChain(scene.visual as VisualBrief, niche);
      if (scene.visual.negative_terms.length) {
        console.log(`[Pexels] Scene ${i + 1} avoid: [${scene.visual.negative_terms.join(', ')}]`);
      }
    } else {
      // Legacy path (no visual brief — old scripts or cron auto-publish)
      queries = [scene.query, ...resolveConceptToVisual(scene.query).slice(0, 2), niche];
    }

    try {
      const result = await tryQueryChain(queries, portrait, apiKey, usedIds);

      if (!result) {
        console.warn(`[Pexels] Scene ${i + 1}: exhausted all ${queries.length} queries, skipping`);
        continue;
      }

      usedIds.add(result.video.id);
      await downloadFile(result.file.link, destPath);
      clipPaths.push(destPath);

      const tried = queries.indexOf(result.usedQuery) + 1;
      console.log(
        `[Pexels] Scene ${i + 1}/${scenes.length}: "${result.usedQuery}"` +
        (tried > 1 ? ` (fallback #${tried})` : '') +
        ` — ID:${result.video.id}`,
      );
    } catch (err) {
      console.warn(`[Pexels] Scene ${i + 1} download failed: ${(err as Error).message}`);
    }
  }

  if (!clipPaths.length) throw new Error('No B-roll clips could be fetched from Pexels');
  return clipPaths;
}
