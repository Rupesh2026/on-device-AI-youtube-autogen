import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';

// ─── Schema tests (pure — no mocks needed) ────────────────────────────

import {
  VisualBriefSchema,
  SceneItemSchema,
  ScriptOutputSchema,
} from '@reelforge/shared';

describe('VisualBriefSchema', () => {
  const validBrief = {
    primary_query:    'stressed woman checking grocery receipt',
    subject:          'person',
    fallback_queries: ['anxious shopper supermarket', 'person looking at prices', 'financial stress shopping'],
    negative_terms:   ['happy', 'smiling', 'luxury'],
    mood:             'tense',
    composition:      'close-up',
    duration_seconds: 8,
  };

  it('accepts a complete valid brief', () => {
    expect(() => VisualBriefSchema.parse(validBrief)).not.toThrow();
  });

  it('coerces an unknown subject to "abstract" via .catch()', () => {
    const result = VisualBriefSchema.parse({ ...validBrief, subject: 'animal' });
    expect(result.subject).toBe('abstract');
  });

  it('coerces an unknown mood to "calm" via .catch()', () => {
    const result = VisualBriefSchema.parse({ ...validBrief, mood: 'sad' });
    expect(result.mood).toBe('calm');
  });

  it('coerces an unknown composition to "any" via .catch()', () => {
    const result = VisualBriefSchema.parse({ ...validBrief, composition: 'fisheye' });
    expect(result.composition).toBe('any');
  });

  it('requires primary_query to be a string', () => {
    expect(() => VisualBriefSchema.parse({ ...validBrief, primary_query: 42 })).toThrow(z.ZodError);
  });

  it('requires fallback_queries to be an array', () => {
    expect(() => VisualBriefSchema.parse({ ...validBrief, fallback_queries: 'one query' })).toThrow(z.ZodError);
  });

  it('accepts all valid moods', () => {
    const moods = ['tense', 'upbeat', 'calm', 'dramatic', 'inspiring', 'mysterious', 'urgent'] as const;
    for (const mood of moods) {
      expect(() => VisualBriefSchema.parse({ ...validBrief, mood })).not.toThrow();
    }
  });

  it('accepts all valid compositions', () => {
    const compositions = ['close-up', 'wide-shot', 'medium-shot', 'aerial', 'any'] as const;
    for (const composition of compositions) {
      expect(() => VisualBriefSchema.parse({ ...validBrief, composition })).not.toThrow();
    }
  });

  it('accepts all valid subjects', () => {
    const subjects = ['person', 'object', 'place', 'concept', 'nature', 'abstract'] as const;
    for (const subject of subjects) {
      expect(() => VisualBriefSchema.parse({ ...validBrief, subject })).not.toThrow();
    }
  });
});

describe('SceneItemSchema', () => {
  it('accepts a scene without visual (backwards compat)', () => {
    const scene = { query: 'person running park', duration: 8, text: 'Just start.' };
    expect(() => SceneItemSchema.parse(scene)).not.toThrow();
    expect(SceneItemSchema.parse(scene).visual).toBeUndefined();
  });

  it('accepts a scene with a full visual brief', () => {
    const scene = {
      query:    'snowball rolling downhill growing larger',
      duration: 10,
      text:     'Compound interest in action.',
      visual: {
        primary_query:    'snowball rolling downhill growing larger',
        subject:          'object',
        fallback_queries: ['coins stacking tall tower', 'plant growing time lapse money', 'investment growing concept'],
        negative_terms:   ['loss', 'decline', 'shrinking'],
        mood:             'inspiring',
        composition:      'wide-shot',
        duration_seconds: 10,
      },
    };
    const parsed = SceneItemSchema.parse(scene);
    expect(parsed.visual?.primary_query).toBe('snowball rolling downhill growing larger');
  });

  it('rejects a scene without a query field', () => {
    expect(() => SceneItemSchema.parse({ duration: 8, text: 'oops' })).toThrow(z.ZodError);
  });
});

describe('ScriptOutputSchema', () => {
  it('validates a full script with visual briefs', () => {
    const script = {
      hook:            'Most people quit before the magic happens.',
      narration:       'The average person gives up three feet from gold.',
      scenes: [{
        query:    'person digging mine almost done',
        duration: 8,
        text:     'Three feet from gold.',
        visual: {
          primary_query:    'person digging mine close to exit',
          subject:          'person',
          fallback_queries: ['miner underground tunnel light', 'person close to goal quitting', 'determination underground dark'],
          negative_terms:   ['giving up', 'celebration', 'success already'],
          mood:             'dramatic',
          composition:      'close-up',
          duration_seconds: 8,
        },
      }],
      cta:             'Follow for daily mindset shifts.',
      seo_title:       'Why You Quit Too Early (3 Feet From Gold)',
      seo_description: 'Most people quit right before success. Here\'s why.',
      seo_tags:        ['mindset', 'motivation', 'success habits', 'never give up', 'self improvement'],
    };
    expect(() => ScriptOutputSchema.parse(script)).not.toThrow();
  });

  it('validates a legacy script without visual briefs', () => {
    const script = {
      hook:            'This changed everything.',
      narration:       'Short narration here.',
      scenes: [{ query: 'person thinking', duration: 6, text: 'Think deeper.' }],
      cta:             'Subscribe now.',
      seo_title:       'Legacy Script Test',
      seo_description: 'A simple test.',
      seo_tags:        ['test'],
    };
    expect(() => ScriptOutputSchema.parse(script)).not.toThrow();
  });
});

// ─── Duration spec tests ──────────────────────────────────────────────
// getDurationSpec is not exported, so we test it indirectly through
// the prompt content via generateScript. We test the boundaries directly
// by importing and calling the function after extracting its logic.

// Since getDurationSpec is internal to script.ts, we test its effects
// through the mock of generateScript (see below). The key invariants are:
//   1 min  → 6–8 scenes,  130–150 words, maxTokens = 1536
//   2 min  → 10–14 scenes, 260–300 words, maxTokens = 2048
//   3 min  → 15–20 scenes, 390–450 words, maxTokens = 3072
//   6 min  → 25–35 scenes, 780–900 words, maxTokens = 4096
//   10 min → 35–50 scenes, 1300–1500 words, maxTokens = 6144

// ─── buildQueryChain tests (pure) ────────────────────────────────────

import { buildQueryChain } from '../lib/pexels';
import type { VisualBrief } from '@reelforge/shared';

const baseBrief: VisualBrief = {
  primary_query:    'stressed woman checking grocery receipt prices',
  subject:          'person',
  fallback_queries: [
    'anxious shopper supermarket',
    'person looking at price tags store',
    'woman grocery shopping worried',
  ],
  negative_terms:   ['happy', 'smiling', 'luxury', 'wealth'],
  mood:             'tense',
  composition:      'close-up',
  duration_seconds: 8,
};

describe('buildQueryChain', () => {
  it('puts primary_query first', () => {
    const chain = buildQueryChain(baseBrief, 'personal finance');
    expect(chain[0]).toBe(baseBrief.primary_query);
  });

  it('includes all fallback_queries', () => {
    const chain = buildQueryChain(baseBrief, 'personal finance');
    for (const fq of baseBrief.fallback_queries) {
      expect(chain).toContain(fq);
    }
  });

  it('fallbacks appear after the primary', () => {
    const chain = buildQueryChain(baseBrief, 'personal finance');
    const primaryIdx = chain.indexOf(baseBrief.primary_query);
    for (const fq of baseBrief.fallback_queries) {
      expect(chain.indexOf(fq)).toBeGreaterThan(primaryIdx);
    }
  });

  it('deduplicates repeated queries', () => {
    const dupBrief: VisualBrief = {
      ...baseBrief,
      fallback_queries: [baseBrief.primary_query, 'unique alt', baseBrief.primary_query],
    };
    const chain = buildQueryChain(dupBrief, 'finance');
    const count = chain.filter(q => q === baseBrief.primary_query).length;
    expect(count).toBe(1);
  });

  it('always includes a mood-based fallback', () => {
    const chain = buildQueryChain(baseBrief, 'personal finance');
    const hasMoodFallback = chain.some(q => q.includes('tense') || q.includes('dramatic'));
    expect(hasMoodFallback).toBe(true);
  });

  it('always ends with the niche as final fallback', () => {
    const chain = buildQueryChain(baseBrief, 'personal finance');
    expect(chain[chain.length - 1]).toBe('personal finance');
  });

  it('returns at least 5 queries', () => {
    const chain = buildQueryChain(baseBrief, 'lifestyle');
    expect(chain.length).toBeGreaterThanOrEqual(5);
  });

  it('hits the concept library for "inflation"', () => {
    const inflationBrief: VisualBrief = {
      ...baseBrief,
      primary_query: 'inflation destroying savings',
      fallback_queries: ['prices going up store', 'empty wallet shopping', 'cost of living rising'],
    };
    const chain = buildQueryChain(inflationBrief, 'finance');
    // Concept library should inject grocery/wallet visuals
    const hasConceptHit = chain.some(q =>
      q.includes('grocery') || q.includes('wallet') || q.includes('dollar bill'),
    );
    expect(hasConceptHit).toBe(true);
  });

  it('hits the concept library for "compound interest"', () => {
    const ciBrief: VisualBrief = {
      ...baseBrief,
      primary_query: 'compound interest over time',
      fallback_queries: ['money growing concept', 'investment returns chart', 'savings account growing'],
    };
    const chain = buildQueryChain(ciBrief, 'finance');
    const hasConceptHit = chain.some(q =>
      q.includes('snowball') || q.includes('coins') || q.includes('plant growing'),
    );
    expect(hasConceptHit).toBe(true);
  });

  it('uses composition-aware generic for person close-up', () => {
    const chain = buildQueryChain({ ...baseBrief, subject: 'person', composition: 'close-up' }, 'lifestyle');
    const hasCompositionQuery = chain.some(q => q.includes('close up') && q.includes('face'));
    expect(hasCompositionQuery).toBe(true);
  });

  it('handles unknown mood without throwing', () => {
    const weirdBrief = { ...baseBrief, mood: 'unknown-mood' as any };
    expect(() => buildQueryChain(weirdBrief, 'lifestyle')).not.toThrow();
  });

  it('handles empty fallback_queries without throwing', () => {
    const noFallbacks: VisualBrief = { ...baseBrief, fallback_queries: [] };
    const chain = buildQueryChain(noFallbacks, 'lifestyle');
    expect(chain[0]).toBe(baseBrief.primary_query);
    expect(chain.length).toBeGreaterThanOrEqual(2);
  });
});

// ─── generateScript tests (mocked ollama) ────────────────────────────

vi.mock('ollama', () => ({
  default: {
    generate: vi.fn(),
  },
}));

import ollama from 'ollama';
import { generateScript } from '../jobs/script';

function makeScriptJSON(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    hook:            'Most people quit too early.',
    narration:       'The average person gives up three feet from gold. [pause:800ms] They never know how close they were.',
    scenes: [
      {
        query:    'person digging mine close to exit',
        duration: 8,
        text:     'Three feet from gold.',
        visual: {
          primary_query:    'person digging mine close to exit',
          subject:          'person',
          fallback_queries: ['miner underground tunnel', 'person close to goal quitting', 'determination underground dark'],
          negative_terms:   ['celebration', 'success'],
          mood:             'dramatic',
          composition:      'close-up',
          duration_seconds: 8,
        },
      },
    ],
    cta:             'Follow for daily mindset tips.',
    seo_title:       'Why You Quit Too Early (3 Feet From Gold)',
    seo_description: 'Most people quit right before their breakthrough.',
    seo_tags:        ['mindset', 'motivation', 'success', 'never give up', 'self improvement'],
    ...overrides,
  });
}

describe('generateScript', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns a validated ScriptOutput on success', async () => {
    vi.mocked(ollama.generate).mockResolvedValue({ response: makeScriptJSON() } as any);

    const result = await generateScript('discipline', 'hook text', 'angle', 'cta text', 1);

    expect(result.hook).toBe('Most people quit too early.');
    expect(result.scenes).toHaveLength(1);
    expect(result.scenes[0].visual?.primary_query).toBe('person digging mine close to exit');
    expect(result.seo_tags).toContain('mindset');
  });

  it('passes the correct model and system prompt to ollama', async () => {
    vi.mocked(ollama.generate).mockResolvedValue({ response: makeScriptJSON() } as any);

    await generateScript('topic', 'hook', 'angle', 'cta', 1);

    const callArgs = vi.mocked(ollama.generate).mock.calls[0][0] as any;
    expect(callArgs.system).toContain('ReelForge ScriptAI');
    expect(callArgs.system).toContain('CAMERA SHOULD SHOW');
    expect(callArgs.format).toBe('json');
  });

  it('uses higher num_predict for longer durations', async () => {
    vi.mocked(ollama.generate).mockResolvedValue({ response: makeScriptJSON() } as any);

    await generateScript('topic', 'hook', 'angle', 'cta', 1);
    const tokens1 = (vi.mocked(ollama.generate).mock.calls[0][0] as any).options.num_predict;

    vi.mocked(ollama.generate).mockResolvedValue({ response: makeScriptJSON() } as any);
    await generateScript('topic', 'hook', 'angle', 'cta', 10);
    const tokens10 = (vi.mocked(ollama.generate).mock.calls[1][0] as any).options.num_predict;

    expect(tokens10).toBeGreaterThan(tokens1);
  });

  it('mentions the correct word target in the prompt for each duration', async () => {
    const cases: Array<[number, string]> = [
      [1,  '130–150'],
      [2,  '260–300'],
      [3,  '390–450'],
      [6,  '780–900'],
      [10, '1300–1500'],
    ];

    for (const [mins, expectedWords] of cases) {
      vi.mocked(ollama.generate).mockResolvedValue({ response: makeScriptJSON() } as any);
      await generateScript('topic', 'hook', 'angle', 'cta', mins);
      const prompt = (vi.mocked(ollama.generate).mock.calls.at(-1)![0] as any).prompt as string;
      expect(prompt).toContain(expectedWords);
    }
  });

  it('throws on invalid JSON from ollama', async () => {
    vi.mocked(ollama.generate).mockResolvedValue({ response: 'not json at all' } as any);
    await expect(generateScript('topic', 'hook', 'angle', 'cta', 1)).rejects.toThrow();
  });

  it('throws when Zod validation fails (missing required field)', async () => {
    const bad = makeScriptJSON({ hook: undefined });
    vi.mocked(ollama.generate).mockResolvedValue({ response: bad } as any);
    await expect(generateScript('topic', 'hook', 'angle', 'cta', 1)).rejects.toThrow(z.ZodError);
  });

  it('accepts a valid script where scenes have no visual field', async () => {
    const noVisual = makeScriptJSON({
      scenes: [{
        query: 'person running park', duration: 8, text: 'Keep moving.',
      }],
    });
    vi.mocked(ollama.generate).mockResolvedValue({ response: noVisual } as any);

    const result = await generateScript('topic', 'hook', 'angle', 'cta', 1);
    expect(result.scenes[0].visual).toBeUndefined();
  });

  it('rejects a script with seo_tags as a string instead of array', async () => {
    const bad = makeScriptJSON({ seo_tags: 'mindset, motivation' });
    vi.mocked(ollama.generate).mockResolvedValue({ response: bad } as any);
    await expect(generateScript('topic', 'hook', 'angle', 'cta', 1)).rejects.toThrow(z.ZodError);
  });
});

// ─── fetchBroll tests (mocked axios + fs) ────────────────────────────

vi.mock('axios');
vi.mock('fs/promises');
vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  return { ...actual, createWriteStream: vi.fn(() => ({ on: vi.fn() })) };
});
vi.mock('stream/promises', () => ({ pipeline: vi.fn().mockResolvedValue(undefined) }));

import axios from 'axios';
import fs from 'fs/promises';
import { fetchBroll } from '../lib/pexels';
import type { SceneItem } from '@reelforge/shared';

function makePexelsVideo(id: number, portrait = true) {
  return {
    id,
    duration: 10,
    video_files: [{
      quality: 'hd',
      file_type: 'video/mp4',
      link: `https://videos.pexels.com/test-${id}.mp4`,
      width:  portrait ? 720  : 1280,
      height: portrait ? 1280 : 720,
    }],
  };
}

function makeScene(overrides: Partial<SceneItem> = {}): SceneItem {
  return {
    query:    'stressed woman checking grocery receipt',
    duration: 8,
    text:     'Prices keep rising.',
    visual: {
      primary_query:    'stressed woman checking grocery receipt',
      subject:          'person',
      fallback_queries: ['anxious shopper supermarket', 'woman looking at prices store', 'financial stress shopping'],
      negative_terms:   ['happy', 'smiling'],
      mood:             'tense',
      composition:      'close-up',
      duration_seconds: 8,
    },
    ...overrides,
  };
}

describe('fetchBroll', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PEXELS_API_KEY = 'test-key';
    vi.mocked(fs.mkdir).mockResolvedValue(undefined);
    vi.mocked(fs.stat).mockResolvedValue({ size: 1000 } as any);
  });

  it('downloads a clip when the primary query succeeds', async () => {
    vi.mocked(axios.get)
      .mockResolvedValueOnce({ data: { videos: [makePexelsVideo(1)], total_results: 1 } }) // search
      .mockResolvedValueOnce({ data: {} }); // download stream

    const scenes = [makeScene()];
    const clips = await fetchBroll('job1', scenes, '/tmp/broll', 'personal finance');

    expect(clips).toHaveLength(1);
    const searchCall = vi.mocked(axios.get).mock.calls[0];
    expect(searchCall[0]).toContain('pexels.com');
    expect((searchCall[1] as any).params.query).toBe('stressed woman checking grocery receipt');
  });

  it('falls back to fallback_queries when primary returns no results', async () => {
    vi.mocked(axios.get)
      .mockResolvedValueOnce({ data: { videos: [], total_results: 0 } })      // primary — no results
      .mockRejectedValueOnce(new Error('orientation'))                          // portrait retry — fails
      .mockResolvedValueOnce({ data: { videos: [makePexelsVideo(2)], total_results: 1 } }) // fallback #1
      .mockResolvedValueOnce({ data: {} });                                     // download

    const scenes = [makeScene()];
    const clips = await fetchBroll('job2', scenes, '/tmp/broll', 'finance');

    expect(clips).toHaveLength(1);
    // Should have tried at least 2 search calls
    const searchCalls = vi.mocked(axios.get).mock.calls.filter(c =>
      (c[0] as string).includes('pexels.com/videos/search'),
    );
    expect(searchCalls.length).toBeGreaterThanOrEqual(2);
  });

  it('skips a failing scene but keeps clips from other scenes that succeeded', async () => {
    // Use a unique primary query for scene 2 so the mock can distinguish it from scene 1.
    // Scene 1 uses the default query; all Pexels calls for it return empty.
    // Scene 2 uses 'unique-good-scene-query' which immediately returns a video.
    const goodVisual: VisualBrief = {
      primary_query:    'unique-good-scene-query',
      subject:          'person',
      fallback_queries: [],
      negative_terms:   [],
      mood:             'calm',
      composition:      'any',
      duration_seconds: 8,
    };

    vi.mocked(axios.get).mockImplementation(async (url: any, opts: any) => {
      // Download calls go to the video CDN, not the search API
      if (!(url as string).includes('/videos/search')) return { data: {} };
      const query: string = (opts as any)?.params?.query ?? '';
      if (query === 'unique-good-scene-query') {
        return { data: { videos: [makePexelsVideo(5)], total_results: 1 } };
      }
      return { data: { videos: [], total_results: 0 } };
    });

    const scenes = [
      makeScene({ text: 'bad scene.' }),
      makeScene({ text: 'good scene.', query: 'unique-good-scene-query', visual: goodVisual }),
    ];
    const clips = await fetchBroll('job3', scenes, '/tmp/broll', 'finance');

    // Scene 1 skipped (all queries exhausted), scene 2 downloaded — 1 clip
    expect(clips).toHaveLength(1);
  });

  it('throws when NO clips at all could be fetched', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: { videos: [], total_results: 0 } });

    await expect(
      fetchBroll('job4', [makeScene(), makeScene()], '/tmp/broll', 'finance'),
    ).rejects.toThrow('No B-roll clips could be fetched');
  });

  it('never uses the same video ID twice across scenes', async () => {
    // Both scenes get the same video ID from Pexels
    vi.mocked(axios.get)
      .mockResolvedValueOnce({ data: { videos: [makePexelsVideo(99)], total_results: 1 } }) // scene 1 search
      .mockResolvedValueOnce({ data: {} })                                                   // scene 1 download
      .mockResolvedValueOnce({ data: { videos: [makePexelsVideo(99)], total_results: 1 } }) // scene 2 primary — same ID, skip
      .mockResolvedValueOnce({ data: { videos: [], total_results: 0 } })                    // scene 2 orientation retry
      .mockResolvedValueOnce({ data: { videos: [makePexelsVideo(42)], total_results: 1 } }) // scene 2 fallback — different ID
      .mockResolvedValueOnce({ data: {} });                                                  // scene 2 download

    const scenes = [makeScene(), makeScene({ text: 'Second scene.' })];
    const clips = await fetchBroll('job5', scenes, '/tmp/broll', 'finance');

    expect(clips).toHaveLength(2);
    // Verify scene 2 used video ID 42, not the duplicate 99
    // Download calls use the link from video_files: "videos.pexels.com/test-<id>.mp4"
    const downloadCalls = vi.mocked(axios.get).mock.calls.filter(c =>
      (c[0] as string).includes('test-42.mp4'),
    );
    expect(downloadCalls.length).toBeGreaterThanOrEqual(1);
  });

  it('handles legacy scenes without visual brief using scene.query', async () => {
    vi.mocked(axios.get)
      .mockResolvedValueOnce({ data: { videos: [makePexelsVideo(7)], total_results: 1 } })
      .mockResolvedValueOnce({ data: {} });

    const legacyScene: SceneItem = { query: 'person running park', duration: 8, text: 'Keep moving.' };
    const clips = await fetchBroll('job6', [legacyScene], '/tmp/broll', 'fitness');

    expect(clips).toHaveLength(1);
    const firstSearch = vi.mocked(axios.get).mock.calls[0];
    expect((firstSearch[1] as any).params.query).toBe('person running park');
  });

  it('creates the temp directory before downloading', async () => {
    vi.mocked(axios.get)
      .mockResolvedValueOnce({ data: { videos: [makePexelsVideo(1)], total_results: 1 } })
      .mockResolvedValueOnce({ data: {} });

    await fetchBroll('job7', [makeScene()], '/tmp/custom-broll', 'finance');

    expect(vi.mocked(fs.mkdir)).toHaveBeenCalledWith('/tmp/custom-broll', { recursive: true });
  });
});
