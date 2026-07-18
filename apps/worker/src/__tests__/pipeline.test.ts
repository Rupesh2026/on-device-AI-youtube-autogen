import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
// the prompt content via generateScript (see the generateScript describe
// block below). The key invariants, keyed by seconds:
//   15s  → 3–4 scenes,   30–40 words,   maxTokens = 512
//   30s  → 4–6 scenes,   65–80 words,   maxTokens = 768
//   60s  → 6–8 scenes,   130–150 words, maxTokens = 1536
//   120s → 10–14 scenes, 260–300 words, maxTokens = 2048
//   180s → 15–20 scenes, 390–450 words, maxTokens = 3072
//   360s → 25–35 scenes, 780–900 words, maxTokens = 4096
//   600s → 35–50 scenes, 1300–1500 words, maxTokens = 6144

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

// script.ts does `import { Ollama } from 'ollama'; const ollama = new Ollama(...)`
// (a class, not a default-export singleton) — mock the constructor to always
// return the same shared `generate` mock so the rest of this file's
// `vi.mocked(ollama.generate)` calls keep working unchanged.
const { generateMock } = vi.hoisted(() => ({ generateMock: vi.fn() }));
vi.mock('ollama', () => ({
  Ollama: vi.fn().mockImplementation(() => ({ generate: generateMock })),
}));

const ollama = { generate: generateMock };
import { generateScript } from '../jobs/script';

// generateScript calls ollama.generate({ stream: true, ... }) and iterates the
// resolved value with `for await`, so the mock must resolve to an async
// iterable yielding chunks with a `.response` field, not a plain object.
async function* fakeStream(response: string): AsyncGenerator<{ response: string }> {
  yield { response };
}

// Long enough to clear every duration bucket's word-count shortfall floor
// (largest: 600s bucket, 1300-word min, 0.85 threshold = 1105) so existing
// tests exercise exactly one ollama.generate call, as originally intended —
// retry behavior is covered by dedicated tests in the generateScript block.
const LONG_ENOUGH_NARRATION = Array(1600).fill('word').join(' ');

function makeScriptJSON(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    hook:            'Most people quit too early.',
    narration:       LONG_ENOUGH_NARRATION,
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
    vi.mocked(ollama.generate).mockResolvedValue(fakeStream(makeScriptJSON()));

    const result = await generateScript('discipline', 'hook text', 'angle', 'cta text', 60);

    expect(result.hook).toBe('Most people quit too early.');
    expect(result.scenes).toHaveLength(1);
    expect(result.scenes[0].visual?.primary_query).toBe('person digging mine close to exit');
    expect(result.seo_tags).toContain('mindset');
  });

  it('passes the correct model and system prompt to ollama', async () => {
    vi.mocked(ollama.generate).mockResolvedValue(fakeStream(makeScriptJSON()));

    await generateScript('topic', 'hook', 'angle', 'cta', 60);

    const callArgs = vi.mocked(ollama.generate).mock.calls[0][0] as any;
    expect(callArgs.system).toContain('ReelForge ScriptAI');
    expect(callArgs.system).toContain('CAMERA SHOULD SHOW');
    expect(callArgs.format).toBe('json');
  });

  it('uses higher num_predict for longer durations', async () => {
    // Both <=180s, single-call — long-form (>180s) routes through per-act
    // chunked generation instead (see the dedicated describe block below).
    vi.mocked(ollama.generate).mockResolvedValue(fakeStream(makeScriptJSON()));

    await generateScript('topic', 'hook', 'angle', 'cta', 60);
    const tokens1 = (vi.mocked(ollama.generate).mock.calls[0][0] as any).options.num_predict;

    vi.mocked(ollama.generate).mockResolvedValue(fakeStream(makeScriptJSON()));
    await generateScript('topic', 'hook', 'angle', 'cta', 180);
    const tokens3 = (vi.mocked(ollama.generate).mock.calls[1][0] as any).options.num_predict;

    expect(tokens3).toBeGreaterThan(tokens1);
  });

  it('mentions the correct word target in the prompt for each duration', async () => {
    // Only <=180s cases here — these are single-call (short-form) durations.
    // Buckets past 180s route through per-act chunked generation (see the
    // "long-form (act-based) generation" describe block below), where the
    // per-call word target is a fraction of the bucket's targetWords, not
    // the bucket's own targetWords string.
    const cases: Array<[number, string]> = [
      [15,  '35–45'],
      [30,  '70–85'],
      [60,  '145–165'],
      [120, '290–325'],
      [180, '430–480'],
    ];

    for (const [seconds, expectedWords] of cases) {
      vi.mocked(ollama.generate).mockResolvedValue(fakeStream(makeScriptJSON()));
      await generateScript('topic', 'hook', 'angle', 'cta', seconds);
      const prompt = (vi.mocked(ollama.generate).mock.calls.at(-1)![0] as any).prompt as string;
      expect(prompt).toContain(expectedWords);
    }
  });

  it('reports the real requested seconds for a custom value, using nearest-bucket word guidance', async () => {
    vi.mocked(ollama.generate).mockResolvedValue(fakeStream(makeScriptJSON()));
    await generateScript('topic', 'hook', 'angle', 'cta', 45);
    const prompt = (vi.mocked(ollama.generate).mock.calls.at(-1)![0] as any).prompt as string;
    expect(prompt).toContain('Target duration: 45 seconds');
    expect(prompt).toContain('145–165'); // nearest bucket is the 60s one
  });

  it('handles duration bucket boundaries correctly', async () => {
    // Boundaries within the single-call (<=180s) range only — see the
    // "long-form (act-based) generation" block for the 180/181s short-form
    // vs. long-form routing boundary, which is multi-call and asserted
    // differently (call count, not a single prompt's word target).
    const boundaryCases: Array<[number, string]> = [
      [15,  '35–45'],    // exactly at 15s bucket ceiling
      [16,  '70–85'],    // just over → next bucket (30s)
    ];
    for (const [seconds, expectedWords] of boundaryCases) {
      vi.mocked(ollama.generate).mockResolvedValue(fakeStream(makeScriptJSON()));
      await generateScript('topic', 'hook', 'angle', 'cta', seconds);
      const prompt = (vi.mocked(ollama.generate).mock.calls.at(-1)![0] as any).prompt as string;
      expect(prompt).toContain(expectedWords);
      expect(prompt).toContain(`Target duration: ${seconds} seconds`);
    }
  });

  it('throws on invalid JSON from ollama after exhausting retries', async () => {
    // mockImplementation (not mockResolvedValue) so each of the 3 retry
    // attempts gets its own fresh async generator — fakeStream's generator
    // is single-use, and generateScript now retries on parse failures too.
    vi.mocked(ollama.generate).mockImplementation(() => Promise.resolve(fakeStream('not json at all')));
    await expect(generateScript('topic', 'hook', 'angle', 'cta', 60)).rejects.toThrow();
    expect(ollama.generate).toHaveBeenCalledTimes(3);
  });

  it('throws when Zod validation fails on every attempt (missing required field)', async () => {
    const bad = makeScriptJSON({ hook: undefined });
    vi.mocked(ollama.generate).mockImplementation(() => Promise.resolve(fakeStream(bad)));
    await expect(generateScript('topic', 'hook', 'angle', 'cta', 60)).rejects.toThrow(z.ZodError);
    expect(ollama.generate).toHaveBeenCalledTimes(3);
  });

  it('accepts a valid script where scenes have no visual field', async () => {
    const noVisual = makeScriptJSON({
      scenes: [{
        query: 'person running park', duration: 8, text: 'Keep moving.',
      }],
    });
    vi.mocked(ollama.generate).mockResolvedValue(fakeStream(noVisual));

    const result = await generateScript('topic', 'hook', 'angle', 'cta', 60);
    expect(result.scenes[0].visual).toBeUndefined();
  });

  it('rejects a script with seo_tags as a string instead of array, on every attempt', async () => {
    const bad = makeScriptJSON({ seo_tags: 'mindset, motivation' });
    vi.mocked(ollama.generate).mockImplementation(() => Promise.resolve(fakeStream(bad)));
    await expect(generateScript('topic', 'hook', 'angle', 'cta', 60)).rejects.toThrow(z.ZodError);
    expect(ollama.generate).toHaveBeenCalledTimes(3);
  });

  it('retries when the first attempt is invalid JSON, and returns the recovered result', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    vi.mocked(ollama.generate)
      .mockResolvedValueOnce(fakeStream('{"hook": "unterminated string oops'))
      .mockResolvedValueOnce(fakeStream(makeScriptJSON()));

    const result = await generateScript('topic', 'hook', 'angle', 'cta', 60);

    expect(ollama.generate).toHaveBeenCalledTimes(2);
    expect(result.hook).toBe('Most people quit too early.');
    // Second attempt's prompt should carry a corrective note about escaping quotes
    const secondPrompt = (vi.mocked(ollama.generate).mock.calls[1][0] as any).prompt as string;
    expect(secondPrompt).toContain('invalid JSON');
    expect(secondPrompt).toContain('escape');
    expect(warnSpy).toHaveBeenCalled();

    warnSpy.mockRestore();
  });

  it('retries when the first attempt is too short, and returns the longer result', async () => {
    const short = Array(30).fill('word').join(' ');   // well under the 60s-bucket retry floor (124 = ceil(145*0.85))
    const long  = Array(150).fill('word').join(' ');  // clears the floor

    vi.mocked(ollama.generate)
      .mockResolvedValueOnce(fakeStream(makeScriptJSON({ narration: short })))
      .mockResolvedValueOnce(fakeStream(makeScriptJSON({ narration: long })));

    const result = await generateScript('topic', 'hook', 'angle', 'cta', 60);

    expect(ollama.generate).toHaveBeenCalledTimes(2);
    expect(result.narration).toBe(long);
  });

  it('gives up after MAX_ATTEMPTS, returns the longest attempt, and logs a warning', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a1 = Array(20).fill('word').join(' ');
    const a2 = Array(50).fill('word').join(' ');
    const a3 = Array(90).fill('word').join(' '); // longest of the three, still short of the 124-word retry floor

    vi.mocked(ollama.generate)
      .mockResolvedValueOnce(fakeStream(makeScriptJSON({ narration: a1 })))
      .mockResolvedValueOnce(fakeStream(makeScriptJSON({ narration: a2 })))
      .mockResolvedValueOnce(fakeStream(makeScriptJSON({ narration: a3 })));

    const result = await generateScript('topic', 'hook', 'angle', 'cta', 60);

    expect(ollama.generate).toHaveBeenCalledTimes(3);
    expect(result.narration).toBe(a3);
    expect(warnSpy).toHaveBeenCalled();

    warnSpy.mockRestore();
  });

  it('does not retry when the first attempt already meets the word-count target', async () => {
    vi.mocked(ollama.generate).mockResolvedValue(fakeStream(makeScriptJSON())); // default fixture is long enough

    await generateScript('topic', 'hook', 'angle', 'cta', 60);

    expect(ollama.generate).toHaveBeenCalledTimes(1);
  });

});

// ─── generateScript — long-form (act-based) generation (>180s) ──────
//
// Long-form durations (>180s) route through per-act chunked generation
// instead of a single mega-call (see generateLongFormScript in script.ts —
// a single call asked for the full 1450-1620 word/35-50 scene target was
// measured, live, to plateau around 800-900 words regardless of the ask).
// ActContinuationSchema only requires {narration, scenes}, and Zod strips
// unknown keys by default, so a single fixture with the FULL ScriptOutput
// shape (hook/cta/seo/narration/scenes) validates against both the act-1
// schema and the continuation-only schema used for every act after it —
// no need for two separate fixture shapes.

describe('generateScript — long-form (act-based) generation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function makeActFixture(narrationWords: number, sceneCount: number): string {
    return JSON.stringify({
      hook: 'Long form hook line.',
      cta: 'Follow for more.',
      seo_title: 'Long Form SEO Title',
      seo_description: 'Long form seo description.',
      seo_tags: ['tag1', 'tag2', 'tag3', 'tag4', 'tag5'],
      narration: Array(narrationWords).fill('actword').join(' '),
      scenes: Array.from({ length: sceneCount }, (_, i) => ({
        query: `act scene ${i}`, duration: 8, text: `Scene ${i}.`,
        visual: {
          primary_query:    `act scene ${i}`,
          subject:          'object',
          fallback_queries: ['alt1', 'alt2', 'alt3'],
          negative_terms:   ['bad'],
          mood:             'calm',
          composition:      'any',
          duration_seconds: 8,
        },
      })),
    });
  }

  it('uses a single ollama call at and below the 180s boundary', async () => {
    vi.mocked(ollama.generate).mockResolvedValue(fakeStream(makeScriptJSON()));
    await generateScript('topic', 'hook', 'angle', 'cta', 180);
    expect(ollama.generate).toHaveBeenCalledTimes(1);
  });

  it('splits into multiple act calls just past the 180s boundary', async () => {
    vi.mocked(ollama.generate).mockImplementation(() => Promise.resolve(fakeStream(makeActFixture(350, 8))));
    await generateScript('topic', 'hook', 'angle', 'cta', 181); // falls in the 360s bucket → 3 acts
    expect(ollama.generate).toHaveBeenCalledTimes(3);
  });

  it('scales act count with duration: 3 acts at 360s, 5 acts at 600s, clamped to 6 beyond that', async () => {
    vi.mocked(ollama.generate).mockImplementation(() => Promise.resolve(fakeStream(makeActFixture(350, 8))));
    await generateScript('topic', 'hook', 'angle', 'cta', 360);
    expect(ollama.generate).toHaveBeenCalledTimes(3);

    vi.clearAllMocks();
    vi.mocked(ollama.generate).mockImplementation(() => Promise.resolve(fakeStream(makeActFixture(350, 8))));
    await generateScript('topic', 'hook', 'angle', 'cta', 600);
    expect(ollama.generate).toHaveBeenCalledTimes(5);

    vi.clearAllMocks();
    vi.mocked(ollama.generate).mockImplementation(() => Promise.resolve(fakeStream(makeActFixture(350, 8))));
    await generateScript('topic', 'hook', 'angle', 'cta', 1200);
    expect(ollama.generate).toHaveBeenCalledTimes(6);
  });

  it('labels each act prompt with its position and total act count', async () => {
    vi.mocked(ollama.generate).mockImplementation(() => Promise.resolve(fakeStream(makeActFixture(350, 8))));
    await generateScript('topic', 'hook', 'angle', 'cta', 600);
    const prompts = vi.mocked(ollama.generate).mock.calls.map((c) => (c[0] as any).prompt as string);
    expect(prompts[0]).toContain('ACT 1 of 5');
    expect(prompts[1]).toContain('ACT 2 of 5');
    expect(prompts[4]).toContain('ACT 5 of 5');
  });

  it('only the first act prompt requests hook/cta/seo fields', async () => {
    vi.mocked(ollama.generate).mockImplementation(() => Promise.resolve(fakeStream(makeActFixture(350, 8))));
    await generateScript('topic', 'hook', 'angle', 'cta', 600);
    const prompts = vi.mocked(ollama.generate).mock.calls.map((c) => (c[0] as any).prompt as string);
    // Match the schema FIELD DEFINITION line, not the "Opening hook concept"
    // input echo (which every act's prompt includes and which, with a test
    // arg literally named "hook", would also contain the substring `"hook"`).
    expect(prompts[0]).toContain('"hook": "string');
    expect(prompts[1]).not.toContain('"hook": "string');
  });

  it('rotates re-hook techniques across acts after the first, without repeating consecutively', async () => {
    vi.mocked(ollama.generate).mockImplementation(() => Promise.resolve(fakeStream(makeActFixture(350, 8))));
    await generateScript('topic', 'hook', 'angle', 'cta', 600);
    const prompts = vi.mocked(ollama.generate).mock.calls.map((c) => (c[0] as any).prompt as string);
    expect(prompts[1]).toContain('RE-HOOK beat using this technique');
    const techniqueLine = (p: string) => p.split('RE-HOOK beat using this technique:')[1]?.split('\n')[0];
    expect(techniqueLine(prompts[1])).not.toBe(techniqueLine(prompts[2]));
  });

  it('signals the true climax/payoff/callback requirement only on the final act', async () => {
    vi.mocked(ollama.generate).mockImplementation(() => Promise.resolve(fakeStream(makeActFixture(350, 8))));
    await generateScript('topic', 'hook', 'angle', 'cta', 360); // 3 acts
    const prompts = vi.mocked(ollama.generate).mock.calls.map((c) => (c[0] as any).prompt as string);
    expect(prompts[0]).not.toContain('FINAL act');
    expect(prompts[1]).not.toContain('FINAL act');
    expect(prompts[2]).toContain('FINAL act');
  });

  it("concatenates every act's narration and scenes into the final script, in order", async () => {
    vi.mocked(ollama.generate).mockImplementation(() => Promise.resolve(fakeStream(makeActFixture(350, 4))));
    const result = await generateScript('topic', 'hook', 'angle', 'cta', 360); // 3 acts
    expect(result.scenes).toHaveLength(12); // 3 acts * 4 scenes
    expect(result.hook).toBe('Long form hook line.');
    expect(result.cta).toBe('Follow for more.');
    expect(result.narration.split(/\s+/).length).toBeGreaterThan(350 * 2); // ~3 acts worth, well above any 1 act
  });

  it('retries an individual act that falls short of its per-act word floor', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    let call = 0;
    vi.mocked(ollama.generate).mockImplementation(() => {
      call++;
      // Act 1 (call 1) succeeds immediately. Act 2 (call 2) is short and
      // retries; its retry (call 3) succeeds. Act 3 (call 4) succeeds.
      if (call === 2) return Promise.resolve(fakeStream(makeActFixture(20, 4)));
      return Promise.resolve(fakeStream(makeActFixture(350, 4)));
    });

    await generateScript('topic', 'hook', 'angle', 'cta', 360); // 3 acts

    expect(ollama.generate).toHaveBeenCalledTimes(4);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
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

  // ─── 429 backoff ─────────────────────────────────────────────────────
  // vi.mock('axios') auto-mocks the whole module, including the static
  // axios.isAxiosError helper — it must be told which rejected values count
  // as a 429 for isRateLimited()/pexelsGet() to see them as rate-limited.

  describe('429 rate-limit backoff', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('backs off once on a 429 and succeeds on the bounded retry', async () => {
      const rateLimitErr = { response: { status: 429, headers: {} } };
      vi.mocked(axios.isAxiosError).mockImplementation((e: any) => e === rateLimitErr);

      vi.mocked(axios.get)
        .mockRejectedValueOnce(rateLimitErr)                                              // primary search — 429
        .mockResolvedValueOnce({ data: { videos: [makePexelsVideo(1)], total_results: 1 } }) // bounded retry — succeeds
        .mockResolvedValueOnce({ data: {} });                                              // download

      const promise = fetchBroll('job-429a', [makeScene()], '/tmp/broll', 'finance');
      await vi.runAllTimersAsync();
      const clips = await promise;

      expect(clips).toHaveLength(1);
      const searchCalls = vi.mocked(axios.get).mock.calls.filter(c => (c[0] as string).includes('/videos/search'));
      expect(searchCalls).toHaveLength(2); // initial 429 + one bounded retry, no more
    });

    it('does not burn a third request when still rate-limited after the bounded retry', async () => {
      const rateLimitErr = { response: { status: 429, headers: {} } };
      vi.mocked(axios.isAxiosError).mockImplementation((e: any) => e === rateLimitErr);
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      vi.mocked(axios.get)
        .mockRejectedValueOnce(rateLimitErr)                                              // primary query, attempt 1 — 429
        .mockRejectedValueOnce(rateLimitErr)                                              // primary query, bounded retry — still 429
        .mockResolvedValueOnce({ data: { videos: [makePexelsVideo(3)], total_results: 1 } }) // next query in chain — succeeds
        .mockResolvedValueOnce({ data: {} });                                              // download

      const promise = fetchBroll('job-429b', [makeScene()], '/tmp/broll', 'finance');
      await vi.runAllTimersAsync();
      const clips = await promise;

      expect(clips).toHaveLength(1);
      // Exactly 3 search calls: 2 for the still-429 primary query (no pointless
      // orientation-less 3rd try on it) + 1 for the next query, which succeeded.
      const searchCalls = vi.mocked(axios.get).mock.calls.filter(c => (c[0] as string).includes('/videos/search'));
      expect(searchCalls).toHaveLength(3);
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('rate limited (429)'));

      warnSpy.mockRestore();
    });

    it('honors a Retry-After header, capped at the max backoff', async () => {
      const rateLimitErr = { response: { status: 429, headers: { 'retry-after': '10' } } };
      vi.mocked(axios.isAxiosError).mockImplementation((e: any) => e === rateLimitErr);
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      vi.mocked(axios.get)
        .mockRejectedValueOnce(rateLimitErr)
        .mockResolvedValueOnce({ data: { videos: [makePexelsVideo(1)], total_results: 1 } })
        .mockResolvedValueOnce({ data: {} });

      const promise = fetchBroll('job-429c', [makeScene()], '/tmp/broll', 'finance');
      await vi.runAllTimersAsync();
      const clips = await promise;

      expect(clips).toHaveLength(1);
      // Retry-After asked for 10s, but the helper caps backoff at 4s (PEXELS_429_MAX_BACKOFF_MS).
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('backing off 4000ms'));

      warnSpy.mockRestore();
    });
  });
});

// ─── TTS / Whisper timeout sizing (mocked axios + supabase) ─────────

vi.mock('@reelforge/db', () => {
  const chain: any = {
    from: vi.fn(() => chain),
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    update: vi.fn(() => chain),
    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
  };
  return { supabase: chain };
});
vi.mock('../lib/voice-clone', () => ({ getUserVoiceCloneUrl: vi.fn().mockResolvedValue(null) }));
vi.mock('../lib/ffprobe', () => ({ getMediaDuration: vi.fn() }));

import { TTSStage } from '../pipeline/stages/tts.stage';
import type { PipelineContext } from '../pipeline/context';
import { generateCaptions } from '../lib/captions';
import { getMediaDuration } from '../lib/ffprobe';

function makeTtsCtx(narrationWords: number): PipelineContext {
  return {
    jobId: 'job-tts-1',
    userId: 'user-1',
    topic: 'test',
    language: 'en',
    jobDir: '/tmp/job-tts-1',
    durationSeconds: 600,
    transitionType: 'cut',
    transitionDurationMs: 500,
    captionStyle: 'clean_white',
    musicEnabled: false,
    script: {
      hook: '', cta: '', seo_title: '', seo_description: '', seo_tags: [],
      narration: Array(narrationWords).fill('word').join(' '),
      scenes: [],
    } as any,
  };
}

describe('TTSStage timeout sizing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sizes the Kokoro synthesis timeout from narration word count', async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: {} });

    await TTSStage.execute(makeTtsCtx(1600)); // top of the 10-minute bucket's word range

    const kokoroCall = vi.mocked(axios.post).mock.calls.find(c => (c[0] as string).includes(':8003'));
    expect(kokoroCall).toBeDefined();
    // Math.max(120_000, round(1600*350)+60_000) = 620_000
    expect((kokoroCall![2] as any).timeout).toBe(620_000);
  });

  it('floors the timeout at 120s for very short narration', async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: {} });

    await TTSStage.execute(makeTtsCtx(10));

    const kokoroCall = vi.mocked(axios.post).mock.calls.find(c => (c[0] as string).includes(':8003'));
    expect((kokoroCall![2] as any).timeout).toBe(120_000);
  });

  it('falls back to edge-tts with its own flat 5-minute timeout when Kokoro fails', async () => {
    vi.mocked(axios.post)
      .mockRejectedValueOnce(new Error('kokoro down'))
      .mockResolvedValueOnce({ data: {} });

    await TTSStage.execute(makeTtsCtx(1600));

    const edgeCall = vi.mocked(axios.post).mock.calls.find(c => (c[0] as string).includes(':8000'));
    expect(edgeCall).toBeDefined();
    expect((edgeCall![2] as any).timeout).toBe(5 * 60 * 1000);
  });
});

describe('generateCaptions timeout sizing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sizes the Whisper timeout from the actual audio duration', async () => {
    vi.mocked(getMediaDuration).mockResolvedValue(600);
    vi.mocked(axios.post).mockResolvedValue({ data: { srt: 'srt content' } });

    await generateCaptions('/tmp/narration.mp3');

    const call = vi.mocked(axios.post).mock.calls.find(c => (c[0] as string).includes('/transcribe'));
    expect(call).toBeDefined();
    // Math.max(120_000, round(600*1500)+30_000) = 930_000
    expect((call![2] as any).timeout).toBe(930_000);
  });

  it('floors the Whisper timeout at 120s for short audio', async () => {
    vi.mocked(getMediaDuration).mockResolvedValue(5);
    vi.mocked(axios.post).mockResolvedValue({ data: { srt: 'srt' } });

    await generateCaptions('/tmp/short.mp3');

    const call = vi.mocked(axios.post).mock.calls.find(c => (c[0] as string).includes('/transcribe'));
    expect((call![2] as any).timeout).toBe(120_000);
  });
});
