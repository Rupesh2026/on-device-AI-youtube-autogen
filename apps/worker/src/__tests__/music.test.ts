import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('fs/promises');

import fs from 'fs/promises';
import { pickDominantMood, pickRandomTrack, selectMusicTrack } from '../lib/music';
import type { SceneItem, VisualBrief } from '@reelforge/shared';

function makeScene(mood?: VisualBrief['mood']): SceneItem {
  return {
    query: 'query', duration: 5, text: 'text',
    visual: mood
      ? {
          primary_query: 'query', subject: 'object', fallback_queries: [], negative_terms: [],
          mood, composition: 'any', duration_seconds: 5,
        }
      : undefined,
  };
}

describe('pickDominantMood', () => {
  it('picks the majority mood across scenes', () => {
    const scenes = [makeScene('calm'), makeScene('calm'), makeScene('upbeat')];
    expect(pickDominantMood(scenes)).toBe('calm');
  });

  it('falls back to calm when no scene has visual/mood data (legacy scripts)', () => {
    const scenes = [makeScene(undefined), makeScene(undefined)];
    expect(pickDominantMood(scenes)).toBe('calm');
  });

  it('falls back to calm for an empty scene list', () => {
    expect(pickDominantMood([])).toBe('calm');
  });

  it('breaks ties deterministically by the fixed MOODS order, not scene order', () => {
    // 'upbeat' appears first in the scene list, but 'tense' comes earlier in
    // the internal MOODS order -- with a 1-1 tie, 'tense' must win.
    const scenes = [makeScene('upbeat'), makeScene('tense')];
    expect(pickDominantMood(scenes)).toBe('tense');
  });

  it('ignores scenes with no mood while still counting the ones that have it', () => {
    const scenes = [makeScene(undefined), makeScene('dramatic'), makeScene('dramatic')];
    expect(pickDominantMood(scenes)).toBe('dramatic');
  });
});

describe('pickRandomTrack', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the element at the index derived from Math.random', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(pickRandomTrack(['a', 'b', 'c'])).toBe('a');

    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    expect(pickRandomTrack(['a', 'b', 'c'])).toBe('c');
  });

  it('throws on an empty array', () => {
    expect(() => pickRandomTrack([])).toThrow();
  });
});

describe('selectMusicTrack', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('picks a track from the mood-matched folder when it has tracks', async () => {
    vi.mocked(fs.readdir).mockImplementation(async (dir: any) => {
      if (String(dir).endsWith('calm')) return ['a.mp3', 'b.mp3'] as any;
      return [] as any;
    });

    const result = await selectMusicTrack([makeScene('calm'), makeScene('calm')], '/fake/music');
    expect(result).toMatch(/calm[\\/](a|b)\.mp3$/);
  });

  it('falls back to general/ when the mood folder is empty', async () => {
    vi.mocked(fs.readdir).mockImplementation(async (dir: any) => {
      if (String(dir).endsWith('general')) return ['fallback.mp3'] as any;
      return [] as any; // the mood-specific folder ('mysterious') has nothing
    });

    const result = await selectMusicTrack([makeScene('mysterious')], '/fake/music');
    expect(result).toMatch(/general[\\/]fallback\.mp3$/);
  });

  it('returns null (not a throw) when both the mood folder and general/ are empty', async () => {
    vi.mocked(fs.readdir).mockResolvedValue([] as any);
    const result = await selectMusicTrack([makeScene('tense')], '/fake/music');
    expect(result).toBeNull();
  });

  it('treats a missing directory (readdir rejection) as empty, not an error', async () => {
    vi.mocked(fs.readdir).mockRejectedValue(new Error('ENOENT: no such file or directory'));
    await expect(selectMusicTrack([makeScene('upbeat')], '/fake/music')).resolves.toBeNull();
  });

  it('ignores non-audio files in the directory listing', async () => {
    vi.mocked(fs.readdir).mockImplementation(async (dir: any) => {
      if (String(dir).endsWith('calm')) return ['track.mp3', 'readme.txt', '.DS_Store'] as any;
      return [] as any;
    });

    const result = await selectMusicTrack([makeScene('calm')], '/fake/music');
    expect(result).toMatch(/track\.mp3$/);
  });

  it('falls back to calm (and its folder) for scripts with no scene mood data at all', async () => {
    vi.mocked(fs.readdir).mockImplementation(async (dir: any) => {
      if (String(dir).endsWith('calm')) return ['default.mp3'] as any;
      return [] as any;
    });

    const legacyScene: SceneItem = { query: 'q', duration: 5, text: 't' }; // no visual field
    const result = await selectMusicTrack([legacyScene], '/fake/music');
    expect(result).toMatch(/calm[\\/]default\.mp3$/);
  });
});
